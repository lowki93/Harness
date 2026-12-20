package com.harness.app.core.services.network.user

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Device
import com.harness.app.core.model.Email
import com.harness.app.core.model.FullName
import com.harness.app.core.model.Profile
import com.harness.app.core.model.ProfileStreamEvent
import com.harness.app.core.model.Username
import com.harness.app.core.model.Password
import com.harness.app.core.model.TwoFactorStatus
import com.harness.app.core.model.User
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.services.network.ApiError
import com.harness.app.mock.fixtures.fixture
import com.harness.app.mock.services.network.ApiClientMock
import java.io.IOException
import java.time.Instant
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private val json = Json { ignoreUnknownKeys = true }

private fun errorCode(name: String): String = Json.decodeFromString<Map<String, String>>(fixture(name).decodeToString()).getValue("code")

@RunWith(Enclosed::class)
class UserNetworkServiceTests {

    class ProfileEvents {
        private val data = fixture("me.json").decodeToString()

        @Test
        fun givenProfileEventsAndPings_whenFollowing_thenEmitsOneProfilePerProfileEventAndAsksForTheStream() = runTest {
            val apiClient = ApiClientMock().apply {
                linesFlow = flowOf(": ping", "", "event: profile", "data: $data", "", ": ping", "event: profile", "data: $data")
            }

            val events = DefaultUserNetworkService(apiClient, json).profileEvents().toList()

            val expected = ProfileStreamEvent.Profile(Profile("ada@example.com", "ada", "Ada Lovelace", "https://media.example.com/avatars/usr_1/photo.jpg"))
            assertEquals(listOf(expected, expected), events)
            assertEquals(UserEndpoint.Events, apiClient.endpoints.single())
        }

        @Test
        fun givenANotificationsEvent_whenFollowing_thenEmitsNotificationsChangedBetweenProfiles() = runTest {
            val apiClient = ApiClientMock().apply {
                linesFlow = flowOf("event: profile", "data: $data", "", "event: notifications", "data: {}", "")
            }

            val events = DefaultUserNetworkService(apiClient, json).profileEvents().toList()

            assertEquals(2, events.size)
            assertTrue(events[0] is ProfileStreamEvent.Profile)
            assertEquals(ProfileStreamEvent.NotificationsChanged, events[1])
        }

        @Test
        fun givenAnotherEventName_whenFollowing_thenIgnoresIt() = runTest {
            val apiClient = ApiClientMock().apply { linesFlow = flowOf("event: other", "data: $data") }

            assertEquals(emptyList<ProfileStreamEvent>(), DefaultUserNetworkService(apiClient, json).profileEvents().toList())
        }

        @Test
        fun givenAMalformedEvent_whenFollowing_thenFailsWithUnexpected() = runTest {
            val apiClient = ApiClientMock().apply { linesFlow = flowOf("event: profile", "data: not json") }

            val error = runCatching { DefaultUserNetworkService(apiClient, json).profileEvents().toList() }.exceptionOrNull()

            assertEquals(AuthError.Unexpected, error)
        }

        @Test
        fun givenEach401_whenFollowing_thenOnlySessionExpiredShowsAsExpired() = runTest {
            val cases = listOf(
                ApiError.HttpStatus(401, errorCode("error-session-expired.json")) to AuthError.SessionExpired,
                ApiError.HttpStatus(401, errorCode("error-unauthenticated.json")) to AuthError.SignedOut,
                ApiError.HttpStatus(401, null) to AuthError.SignedOut,
            )
            cases.forEach { (apiError, expected) ->
                val apiClient = ApiClientMock().apply { linesFlow = flow { throw apiError } }

                val error = runCatching { DefaultUserNetworkService(apiClient, json).profileEvents().toList() }.exceptionOrNull()

                assertEquals(expected, error)
            }
        }

        @Test
        fun givenATransportFailure_whenFollowing_thenFailsWithTransport() = runTest {
            val apiClient = ApiClientMock().apply { linesFlow = flow { throw ApiError.Transport(IOException("reset")) } }

            val error = runCatching { DefaultUserNetworkService(apiClient, json).profileEvents().toList() }.exceptionOrNull()

            assertEquals(AuthError.Transport, error)
        }
    }

    class Avatar {
        @Test
        fun givenTheUploadFixture_whenRequestingAnUpload_thenReturnsTheTicketAndSendsTheTypeAndLength() = runTest {
            val apiClient = ApiClientMock(fixture("avatar-upload.json"))

            val ticket = DefaultUserNetworkService(apiClient, json).requestAvatarUpload("image/jpeg", 1234)

            assertEquals("avatars/usr_1/0b9f.jpg", ticket.key)
            assertEquals(true, ticket.uploadUrl.startsWith("https://account.r2.cloudflarestorage.com/"))
            val endpoint = apiClient.endpoints.single() as UserEndpoint.RequestAvatarUpload
            assertEquals("image/jpeg", endpoint.contentType)
            assertEquals(1234, endpoint.contentLength)
        }

        @Test
        fun givenMeFixture_whenConfirmingTheAvatar_thenReturnsTheProfileWithItsAvatarUrlAndSendsTheKey() = runTest {
            val apiClient = ApiClientMock(fixture("me.json"))

            val profile = DefaultUserNetworkService(apiClient, json).confirmAvatar("avatars/usr_1/photo.jpg")

            assertEquals("https://media.example.com/avatars/usr_1/photo.jpg", profile.avatarUrl)
            assertEquals(UserEndpoint.ConfirmAvatar("avatars/usr_1/photo.jpg").path, apiClient.endpoints.single().path)
            assertEquals("avatars/usr_1/photo.jpg", (apiClient.endpoints.single() as UserEndpoint.ConfirmAvatar).key)
        }

        @Test
        fun givenANoContentAnswer_whenRemovingTheAvatar_thenSendsTheDelete() = runTest {
            val apiClient = ApiClientMock(ByteArray(0), statusCode = 204)

            DefaultUserNetworkService(apiClient, json).removeAvatar()

            assertEquals(UserEndpoint.RemoveAvatar, apiClient.endpoints.single())
        }

        @Test
        fun givenAMalformedUploadBody_whenRequestingAnUpload_thenThrowsUnexpected() = runTest {
            val service = DefaultUserNetworkService(ApiClientMock("not json".toByteArray()), json)

            assertEquals(AuthError.Unexpected, runCatching { service.requestAvatarUpload("image/jpeg", 1) }.exceptionOrNull())
        }

        @Test
        fun givenEachErrorFixture_whenUsingThePhotoCalls_thenMapsItToItsDomainError() = runTest {
            val expectations = mapOf(
                "error-avatar-not-uploaded.json" to AuthError.AvatarNotUploaded,
                "error-storage-unavailable.json" to AuthError.StorageUnavailable,
                "error-too-many-attempts.json" to AuthError.TooManyAttempts,
                "error-invalid-input.json" to AuthError.InvalidInput,
            )
            for ((name, expected) in expectations) {
                val failure = Result.failure<ByteArray>(ApiError.HttpStatus(400, errorCode(name)))
                val service = DefaultUserNetworkService(ApiClientMock(failure), json)

                assertEquals(name, expected, runCatching { service.requestAvatarUpload("image/jpeg", 1) }.exceptionOrNull())
                assertEquals(name, expected, runCatching { service.confirmAvatar("k") }.exceptionOrNull())
                assertEquals(name, expected, runCatching { service.removeAvatar() }.exceptionOrNull())
            }
        }

        @Test
        fun givenEach401_whenRemovingTheAvatar_thenOnlySessionExpiredShowsAsExpired() = runTest {
            val expectations = mapOf(
                ApiError.HttpStatus(401, errorCode("error-session-expired.json")) to AuthError.SessionExpired,
                ApiError.HttpStatus(401, errorCode("error-unauthenticated.json")) to AuthError.SignedOut,
            )
            for ((apiError, expected) in expectations) {
                val service = DefaultUserNetworkService(ApiClientMock(Result.failure(apiError)), json)

                assertEquals("$apiError", expected, runCatching { service.removeAvatar() }.exceptionOrNull())
            }
        }

        @Test
        fun givenATransportFailure_whenConfirmingTheAvatar_thenThrowsTransport() = runTest {
            val service = DefaultUserNetworkService(ApiClientMock(Result.failure(ApiError.Transport(IOException()))), json)

            assertEquals(AuthError.Transport, runCatching { service.confirmAvatar("k") }.exceptionOrNull())
        }
    }

    class Me {
        @Test
        fun givenMeFixture_whenFetchingMe_thenReturnsTheUserAndSendsMe() = runTest {
            val apiClient = ApiClientMock(fixture("me.json"))

            val user = DefaultUserNetworkService(apiClient, json).me()

            assertEquals(User("ada@example.com"), user)
            assertEquals(UserEndpoint.Me, apiClient.endpoints.single())
        }

        @Test
        fun givenMalformedBody_whenFetchingMe_thenThrowsUnexpected() = runTest {
            val service = DefaultUserNetworkService(ApiClientMock("not json".toByteArray()), json)

            val error = runCatching { service.me() }.exceptionOrNull()

            assertEquals(AuthError.Unexpected, error)
        }
    }

    class ProfileRead {
        @Test
        fun givenMeFixture_whenFetchingTheProfile_thenReturnsEveryFieldAndSendsMe() = runTest {
            val apiClient = ApiClientMock(fixture("me.json"))

            val profile = DefaultUserNetworkService(apiClient, json).profile()

            assertEquals(
                Profile("ada@example.com", "ada", "Ada Lovelace", "https://media.example.com/avatars/usr_1/photo.jpg"),
                profile,
            )
            assertEquals(UserEndpoint.Me, apiClient.endpoints.single())
        }

        @Test
        fun givenNullFields_whenFetchingTheProfile_thenTheyStayNull() = runTest {
            val body = """{"email":"ada@example.com","username":null,"fullName":null,"avatarUrl":null}""".toByteArray()

            val profile = DefaultUserNetworkService(ApiClientMock(body), json).profile()

            assertEquals(Profile("ada@example.com"), profile)
        }

        @Test
        fun givenMalformedBody_whenFetchingTheProfile_thenThrowsUnexpected() = runTest {
            val error = runCatching { DefaultUserNetworkService(ApiClientMock("nope".toByteArray()), json).profile() }.exceptionOrNull()

            assertEquals(AuthError.Unexpected, error)
        }
    }

    class ProfileUpdate {
        @Test
        fun givenMeFixture_whenUpdatingTheProfile_thenReturnsTheSavedProfileAndSendsBothFields() = runTest {
            val apiClient = ApiClientMock(fixture("me.json"))

            val profile = DefaultUserNetworkService(apiClient, json).updateProfile(Username.parse("ada"), FullName.parse("Ada Lovelace"))

            assertEquals("Ada Lovelace", profile.fullName)
            val endpoint = apiClient.endpoints.single() as UserEndpoint.UpdateProfile
            assertEquals(Username.parse("ada"), endpoint.username)
            assertEquals(FullName.parse("Ada Lovelace"), endpoint.fullName)
        }

        @Test
        fun givenEachErrorFixture_whenUpdatingTheProfile_thenMapsItToItsDomainError() = runTest {
            val expectations = mapOf(
                "error-username-taken.json" to AuthError.UsernameTaken,
                "error-invalid-input.json" to AuthError.InvalidInput,
                "error-too-many-attempts.json" to AuthError.TooManyAttempts,
            )
            for ((name, expected) in expectations) {
                val failure = Result.failure<ByteArray>(ApiError.HttpStatus(409, errorCode(name)))
                val service = DefaultUserNetworkService(ApiClientMock(failure), json)

                val error = runCatching { service.updateProfile(null, null) }.exceptionOrNull()

                assertEquals(name, expected, error)
            }
        }

        @Test
        fun givenEach401_whenUpdatingTheProfile_thenOnlySessionExpiredShowsAsExpired() = runTest {
            val expectations = mapOf(
                ApiError.HttpStatus(401, errorCode("error-session-expired.json")) to AuthError.SessionExpired,
                ApiError.HttpStatus(401, errorCode("error-unauthenticated.json")) to AuthError.SignedOut,
            )
            for ((apiError, expected) in expectations) {
                val service = DefaultUserNetworkService(ApiClientMock(Result.failure(apiError)), json)

                assertEquals("$apiError", expected, runCatching { service.updateProfile(null, null) }.exceptionOrNull())
            }
        }

        @Test
        fun givenTransportFailure_whenUpdatingTheProfile_thenThrowsTransport() = runTest {
            val service = DefaultUserNetworkService(ApiClientMock(Result.failure(ApiError.Transport(IOException("offline")))), json)

            assertEquals(AuthError.Transport, runCatching { service.updateProfile(null, null) }.exceptionOrNull())
        }
    }

    class SessionErrors {
        @Test
        fun givenEach401_whenFetchingMe_thenOnlySessionExpiredShowsAsExpired() = runTest {
            val expectations = mapOf(
                ApiError.HttpStatus(401, errorCode("error-session-expired.json")) to AuthError.SessionExpired,
                ApiError.HttpStatus(401, errorCode("error-unauthenticated.json")) to AuthError.SignedOut,
                ApiError.HttpStatus(401, null) to AuthError.SignedOut,
            )
            for ((apiError, expected) in expectations) {
                val service = DefaultUserNetworkService(ApiClientMock(Result.failure(apiError)), json)

                val error = runCatching { service.me() }.exceptionOrNull()

                assertEquals("$apiError", expected, error)
            }
        }

        @Test
        fun givenServerError_whenFetchingMe_thenThrowsUnexpected() = runTest {
            val service = DefaultUserNetworkService(ApiClientMock(Result.failure(ApiError.HttpStatus(500))), json)

            val error = runCatching { service.me() }.exceptionOrNull()

            assertEquals(AuthError.Unexpected, error)
        }

        @Test
        fun givenTransportFailure_whenFetchingMe_thenThrowsTransport() = runTest {
            val apiError = ApiError.Transport(IOException("offline"))
            val service = DefaultUserNetworkService(ApiClientMock(Result.failure(apiError)), json)

            val error = runCatching { service.me() }.exceptionOrNull()

            assertEquals(AuthError.Transport, error)
        }
    }

    class Actions {
        private val newPassword = Password.new("new-secret1")!!
        private val newEmail = Email.parse("new@example.com")!!
        private val code = VerificationCode.parse("123456")!!

        @Test
        fun givenSuccess_whenChangingThePassword_thenSendsTheEndpoint() = runTest {
            val apiClient = ApiClientMock(ByteArray(0), statusCode = 204)

            DefaultUserNetworkService(apiClient, json).changePassword("old-secret1", newPassword)

            val endpoint = apiClient.endpoints.single() as UserEndpoint.ChangePassword
            assertEquals("/v1/users/me/password", endpoint.path)
        }

        @Test
        fun givenSuccess_whenRequestingAnEmailChangeAndResending_thenSendsEachEndpoint() = runTest {
            val apiClient = ApiClientMock(ByteArray(0), statusCode = 204)
            val service = DefaultUserNetworkService(apiClient, json)

            service.requestEmailChange(newEmail, "old-secret1")
            service.resendEmailChange()

            assertEquals(listOf("/v1/users/me/email", "/v1/users/me/email/resend"), apiClient.endpoints.map { it.path })
        }

        @Test
        fun givenEmailBody_whenConfirming_thenReturnsTheNewUser() = runTest {
            val apiClient = ApiClientMock("""{"email":"new@example.com"}""".toByteArray())

            val user = DefaultUserNetworkService(apiClient, json).confirmEmailChange(code)

            assertEquals(User("new@example.com"), user)
            assertEquals("/v1/users/me/email/verify", apiClient.endpoints.single().path)
        }

        @Test
        fun givenMalformedBody_whenConfirming_thenThrowsUnexpected() = runTest {
            val service = DefaultUserNetworkService(ApiClientMock("not json".toByteArray()), json)

            assertEquals(AuthError.Unexpected, runCatching { service.confirmEmailChange(code) }.exceptionOrNull())
        }

        @Test
        fun givenSuccess_whenDeletingTheUser_thenSendsTheEndpointWithThePassword() = runTest {
            val apiClient = ApiClientMock(ByteArray(0), statusCode = 204)

            DefaultUserNetworkService(apiClient, json).deleteUser("old-secret1")

            val endpoint = apiClient.endpoints.single() as UserEndpoint.DeleteUser
            assertEquals("/v1/users/me/delete", endpoint.path)
            assertEquals("old-secret1", endpoint.currentPassword)
        }

        @Test
        fun givenEachError_whenDeletingTheUser_thenMapsItToItsDomainError() = runTest {
            val expectations = mapOf(
                ApiError.HttpStatus(403, errorCode("error-incorrect-password.json")) to AuthError.IncorrectPassword,
                ApiError.HttpStatus(429, errorCode("error-too-many-attempts.json")) to AuthError.TooManyAttempts,
                ApiError.HttpStatus(400, errorCode("error-invalid-input.json")) to AuthError.InvalidInput,
                ApiError.HttpStatus(401, errorCode("error-session-expired.json")) to AuthError.SessionExpired,
                ApiError.HttpStatus(401, errorCode("error-unauthenticated.json")) to AuthError.SignedOut,
                ApiError.HttpStatus(500, null) to AuthError.Unexpected,
                ApiError.Transport(IOException("offline")) to AuthError.Transport,
            )
            for ((apiError, expected) in expectations) {
                val service = DefaultUserNetworkService(ApiClientMock(Result.failure(apiError)), json)

                val error = runCatching { service.deleteUser("old-secret1") }.exceptionOrNull()

                assertEquals("$apiError", expected, error)
            }
        }

        @Test
        fun givenEachErrorFixture_whenChangingThePassword_thenMapsItToItsDomainError() = runTest {
            val expectations = mapOf(
                ApiError.HttpStatus(403, errorCode("error-incorrect-password.json")) to AuthError.IncorrectPassword,
                ApiError.HttpStatus(429, errorCode("error-too-many-attempts.json")) to AuthError.TooManyAttempts,
                ApiError.HttpStatus(400, errorCode("error-invalid-input.json")) to AuthError.InvalidInput,
                ApiError.HttpStatus(500, null) to AuthError.Unexpected,
            )
            for ((apiError, expected) in expectations) {
                val service = DefaultUserNetworkService(ApiClientMock(Result.failure(apiError)), json)

                val error = runCatching { service.changePassword("old-secret1", newPassword) }.exceptionOrNull()

                assertEquals("$apiError", expected, error)
            }
        }

        @Test
        fun givenEachErrorFixture_whenRequestingAnEmailChange_thenMapsItToItsDomainError() = runTest {
            val expectations = mapOf(
                ApiError.HttpStatus(400, errorCode("error-email-unchanged.json")) to AuthError.EmailUnchanged,
                ApiError.HttpStatus(409, errorCode("error-email-taken.json")) to AuthError.EmailTaken,
                ApiError.HttpStatus(403, errorCode("error-incorrect-password.json")) to AuthError.IncorrectPassword,
                ApiError.HttpStatus(429, errorCode("error-too-many-attempts.json")) to AuthError.TooManyAttempts,
            )
            for ((apiError, expected) in expectations) {
                val service = DefaultUserNetworkService(ApiClientMock(Result.failure(apiError)), json)

                val error = runCatching { service.requestEmailChange(newEmail, "old-secret1") }.exceptionOrNull()

                assertEquals("$apiError", expected, error)
            }
        }

        @Test
        fun givenEachErrorFixture_whenConfirming_thenMapsItToItsDomainError() = runTest {
            val expectations = mapOf(
                ApiError.HttpStatus(400, errorCode("error-incorrect-code.json")) to AuthError.IncorrectCode,
                ApiError.HttpStatus(400, errorCode("error-code-expired.json")) to AuthError.CodeExpired,
                ApiError.HttpStatus(409, errorCode("error-email-taken.json")) to AuthError.EmailTaken,
            )
            for ((apiError, expected) in expectations) {
                val service = DefaultUserNetworkService(ApiClientMock(Result.failure(apiError)), json)

                val error = runCatching { service.confirmEmailChange(code) }.exceptionOrNull()

                assertEquals("$apiError", expected, error)
            }
        }

        @Test
        fun givenResendLimit_whenResending_thenThrowsTooManyAttempts() = runTest {
            val apiError = ApiError.HttpStatus(429, errorCode("error-too-many-attempts.json"))
            val service = DefaultUserNetworkService(ApiClientMock(Result.failure(apiError)), json)

            assertEquals(AuthError.TooManyAttempts, runCatching { service.resendEmailChange() }.exceptionOrNull())
        }

        @Test
        fun givenEach401_whenAnyAction_thenOnlySessionExpiredShowsAsExpired() = runTest {
            val expectations = mapOf(
                ApiError.HttpStatus(401, errorCode("error-session-expired.json")) to AuthError.SessionExpired,
                ApiError.HttpStatus(401, errorCode("error-unauthenticated.json")) to AuthError.SignedOut,
            )
            for ((apiError, expected) in expectations) {
                val service = DefaultUserNetworkService(ApiClientMock(Result.failure(apiError)), json)

                assertEquals("$apiError", expected, runCatching { service.changePassword("old-secret1", newPassword) }.exceptionOrNull())
                assertEquals("$apiError", expected, runCatching { service.requestEmailChange(newEmail, "old-secret1") }.exceptionOrNull())
                assertEquals("$apiError", expected, runCatching { service.confirmEmailChange(code) }.exceptionOrNull())
                assertEquals("$apiError", expected, runCatching { service.resendEmailChange() }.exceptionOrNull())
            }
        }

        @Test
        fun givenTransportFailure_whenAnyAction_thenThrowsTransport() = runTest {
            val service = DefaultUserNetworkService(ApiClientMock(Result.failure(ApiError.Transport(IOException("offline")))), json)

            assertEquals(AuthError.Transport, runCatching { service.changePassword("old-secret1", newPassword) }.exceptionOrNull())
            assertEquals(AuthError.Transport, runCatching { service.confirmEmailChange(code) }.exceptionOrNull())
        }
    }

    class Devices {
        @Test
        fun givenSessionsFixture_whenListingDevices_thenMapsThemInOrderAndSendsTheEndpoint() = runTest {
            val apiClient = ApiClientMock(fixture("sessions.json"))

            val devices = DefaultUserNetworkService(apiClient, json).devices()

            assertEquals(
                listOf(
                    Device("ses_current", "Harness-Android", Instant.parse("2026-11-28T09:30:00Z"), Instant.parse("2026-12-06T08:00:00Z"), true),
                    Device("ses_other", null, Instant.parse("2026-11-12T10:00:00Z"), Instant.parse("2026-11-14T10:00:00Z"), false),
                ),
                devices,
            )
            assertEquals(UserEndpoint.Sessions, apiClient.endpoints.single())
        }

        @Test
        fun givenMalformedBody_whenListingDevices_thenThrowsUnexpected() = runTest {
            val service = DefaultUserNetworkService(ApiClientMock("not json".toByteArray()), json)

            assertEquals(AuthError.Unexpected, runCatching { service.devices() }.exceptionOrNull())
        }

        @Test
        fun givenAnUnparsableDate_whenListingDevices_thenThrowsUnexpected() = runTest {
            val body = """{"sessions":[{"id":"a","label":null,"signedInAt":"yesterday","lastActiveAt":"today","current":true}]}"""
            val service = DefaultUserNetworkService(ApiClientMock(body.toByteArray()), json)

            assertEquals(AuthError.Unexpected, runCatching { service.devices() }.exceptionOrNull())
        }
    }

    class LogOutDevices {
        @Test
        fun givenSuccess_whenLoggingOutOneDevice_thenSendsTheEndpointWithItsId() = runTest {
            val apiClient = ApiClientMock(ByteArray(0), statusCode = 204)

            DefaultUserNetworkService(apiClient, json).logOutDevice("ses_other")

            assertEquals("/v1/users/me/sessions/ses_other/log-out", apiClient.endpoints.single().path)
        }

        @Test
        fun givenSuccess_whenLoggingOutOtherDevices_thenSendsTheEndpoint() = runTest {
            val apiClient = ApiClientMock(ByteArray(0), statusCode = 204)

            DefaultUserNetworkService(apiClient, json).logOutOtherDevices()

            assertEquals(UserEndpoint.LogOutOtherSessions, apiClient.endpoints.single())
        }

        @Test
        fun givenEach401_whenAnyDeviceCall_thenOnlySessionExpiredShowsAsExpired() = runTest {
            val expectations = mapOf(
                ApiError.HttpStatus(401, errorCode("error-session-expired.json")) to AuthError.SessionExpired,
                ApiError.HttpStatus(401, errorCode("error-unauthenticated.json")) to AuthError.SignedOut,
            )
            for ((apiError, expected) in expectations) {
                val service = DefaultUserNetworkService(ApiClientMock(Result.failure(apiError)), json)

                assertEquals("$apiError", expected, runCatching { service.devices() }.exceptionOrNull())
                assertEquals("$apiError", expected, runCatching { service.logOutDevice("ses_other") }.exceptionOrNull())
                assertEquals("$apiError", expected, runCatching { service.logOutOtherDevices() }.exceptionOrNull())
            }
        }

        @Test
        fun givenTransportOrServerFailure_whenAnyDeviceCall_thenSurfacesWithoutSigningOut() = runTest {
            val transport = DefaultUserNetworkService(ApiClientMock(Result.failure(ApiError.Transport(IOException("offline")))), json)
            val server = DefaultUserNetworkService(ApiClientMock(Result.failure(ApiError.HttpStatus(500))), json)

            assertEquals(AuthError.Transport, runCatching { transport.logOutDevice("ses_other") }.exceptionOrNull())
            assertEquals(AuthError.Unexpected, runCatching { server.logOutOtherDevices() }.exceptionOrNull())
            assertEquals(AuthError.Unexpected, runCatching { server.devices() }.exceptionOrNull())
        }
    }

    class TwoFactor {
        @Test
        fun givenPasskeysFixture_whenReadingTheStatus_thenCountsThemAndGetsTheList() = runTest {
            val apiClient = ApiClientMock(fixture("passkeys.json"))

            val status = DefaultUserNetworkService(apiClient, json).twoFactorStatus()

            assertEquals(TwoFactorStatus(passkeyCount = 2), status)
            assertEquals(UserEndpoint.Passkeys, apiClient.endpoints.single())
        }

        @Test
        fun givenAnEmptyList_whenReadingTheStatus_thenTwoFactorIsOff() = runTest {
            val status = DefaultUserNetworkService(ApiClientMock(fixture("passkeys-empty.json")), json).twoFactorStatus()

            assertEquals(TwoFactorStatus(passkeyCount = 0), status)
        }

        @Test
        fun givenFailures_whenReadingTheStatus_thenThrowsTheMatchingAuthError() = runTest {
            val expectations = mapOf(
                ApiError.HttpStatus(401, "session_expired") to AuthError.SessionExpired,
                ApiError.Transport(IOException("offline")) to AuthError.Transport,
                ApiError.HttpStatus(500) to AuthError.Unexpected,
            )
            for ((apiError, expected) in expectations) {
                val service = DefaultUserNetworkService(ApiClientMock(Result.failure(apiError)), json)

                assertEquals("$apiError", expected, runCatching { service.twoFactorStatus() }.exceptionOrNull())
            }
        }

        @Test
        fun givenAnUnreadableBody_whenReadingTheStatus_thenThrowsUnexpected() = runTest {
            val service = DefaultUserNetworkService(ApiClientMock("nope".toByteArray()), json)

            assertEquals(AuthError.Unexpected, runCatching { service.twoFactorStatus() }.exceptionOrNull())
        }
    }
}
