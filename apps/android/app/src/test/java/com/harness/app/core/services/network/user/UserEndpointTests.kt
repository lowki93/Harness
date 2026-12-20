package com.harness.app.core.services.network.user

import com.harness.app.core.model.Email
import com.harness.app.core.model.FullName
import com.harness.app.core.model.Password
import com.harness.app.core.model.Username
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.services.network.HttpMethod
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private fun UserEndpoint.jsonBody(): JsonObject = Json.decodeFromString(requireNotNull(body).decodeToString())

@RunWith(Enclosed::class)
class UserEndpointTests {

    class Me {
        @Test
        fun givenMe_whenBuildingTheRequest_thenGetsTheCurrentUserWithAuthentication() {
            val endpoint = UserEndpoint.Me

            assertEquals("/v1/users/me", endpoint.path)
            assertEquals(HttpMethod.GET, endpoint.method)
            assertNull(endpoint.body)
            assertTrue(endpoint.requiresAuthentication)
        }
    }

    class UpdateProfile {
        @Test
        fun givenBothFields_thenPutsThemAuthenticated() {
            val endpoint = UserEndpoint.UpdateProfile(Username.parse("Kevin_B"), FullName.parse("Kevin B"))

            assertEquals("/v1/users/me/profile", endpoint.path)
            assertEquals(HttpMethod.PUT, endpoint.method)
            assertTrue(endpoint.requiresAuthentication)
            assertEquals(
                JsonObject(mapOf("username" to JsonPrimitive("kevin_b"), "fullName" to JsonPrimitive("Kevin B"))),
                endpoint.jsonBody(),
            )
        }

        @Test
        fun givenClearedFields_thenSendsExplicitNulls() {
            val endpoint = UserEndpoint.UpdateProfile(username = null, fullName = null)

            assertEquals(
                JsonObject(mapOf("username" to JsonNull, "fullName" to JsonNull)),
                endpoint.jsonBody(),
            )
        }
    }

    class ChangePassword {
        private val endpoint = UserEndpoint.ChangePassword("old-secret1", Password.new("new-secret1")!!)

        @Test
        fun givenChangePassword_thenPostsBothPasswordsAuthenticated() {
            assertEquals("/v1/users/me/password", endpoint.path)
            assertEquals(HttpMethod.POST, endpoint.method)
            assertTrue(endpoint.requiresAuthentication)
            assertEquals(
                JsonObject(mapOf("currentPassword" to JsonPrimitive("old-secret1"), "newPassword" to JsonPrimitive("new-secret1"))),
                endpoint.jsonBody(),
            )
        }

        @Test
        fun givenChangePassword_whenPrinted_thenHidesBothPasswords() {
            assertFalse(endpoint.toString().contains("old-secret1"))
            assertFalse(endpoint.toString().contains("new-secret1"))
        }
    }

    class Avatar {
        @Test
        fun givenRequestAvatarUpload_thenPostsTheTypeAndLengthAuthenticated() {
            val endpoint = UserEndpoint.RequestAvatarUpload("image/jpeg", 123_456)

            assertEquals("/v1/users/me/avatar/upload", endpoint.path)
            assertEquals(HttpMethod.POST, endpoint.method)
            assertTrue(endpoint.requiresAuthentication)
            assertEquals(
                JsonObject(mapOf("contentType" to JsonPrimitive("image/jpeg"), "contentLength" to JsonPrimitive(123_456))),
                endpoint.jsonBody(),
            )
        }

        @Test
        fun givenConfirmAvatar_thenPutsTheKeyAuthenticated() {
            val endpoint = UserEndpoint.ConfirmAvatar("avatars/usr_1/0b9f.jpg")

            assertEquals("/v1/users/me/avatar", endpoint.path)
            assertEquals(HttpMethod.PUT, endpoint.method)
            assertTrue(endpoint.requiresAuthentication)
            assertEquals(JsonObject(mapOf("key" to JsonPrimitive("avatars/usr_1/0b9f.jpg"))), endpoint.jsonBody())
        }

        @Test
        fun givenRemoveAvatar_thenDeletesWithoutABodyAuthenticated() {
            val endpoint = UserEndpoint.RemoveAvatar

            assertEquals("/v1/users/me/avatar", endpoint.path)
            assertEquals(HttpMethod.DELETE, endpoint.method)
            assertNull(endpoint.body)
            assertTrue(endpoint.requiresAuthentication)
        }
    }

    class DeleteUser {
        private val endpoint = UserEndpoint.DeleteUser("old-secret1")

        @Test
        fun givenDeleteUser_thenPostsTheCurrentPasswordAuthenticated() {
            assertEquals("/v1/users/me/delete", endpoint.path)
            assertEquals(HttpMethod.POST, endpoint.method)
            assertTrue(endpoint.requiresAuthentication)
            assertEquals(JsonObject(mapOf("currentPassword" to JsonPrimitive("old-secret1"))), endpoint.jsonBody())
        }

        @Test
        fun givenDeleteUser_whenPrinted_thenHidesThePassword() {
            assertFalse(endpoint.toString().contains("old-secret1"))
        }
    }

    class RequestEmailChange {
        private val endpoint = UserEndpoint.RequestEmailChange(Email.parse("new@example.com")!!, "old-secret1")

        @Test
        fun givenRequestEmailChange_thenPostsTheNewEmailAndThePasswordAuthenticated() {
            assertEquals("/v1/users/me/email", endpoint.path)
            assertEquals(HttpMethod.POST, endpoint.method)
            assertTrue(endpoint.requiresAuthentication)
            assertEquals(
                JsonObject(mapOf("newEmail" to JsonPrimitive("new@example.com"), "currentPassword" to JsonPrimitive("old-secret1"))),
                endpoint.jsonBody(),
            )
        }

        @Test
        fun givenRequestEmailChange_whenPrinted_thenHidesThePassword() {
            assertFalse(endpoint.toString().contains("old-secret1"))
        }
    }

    class ConfirmEmailChange {
        private val endpoint = UserEndpoint.ConfirmEmailChange(VerificationCode.parse("123456")!!)

        @Test
        fun givenConfirmEmailChange_thenPostsTheCodeAuthenticated() {
            assertEquals("/v1/users/me/email/verify", endpoint.path)
            assertEquals(HttpMethod.POST, endpoint.method)
            assertTrue(endpoint.requiresAuthentication)
            assertEquals(JsonObject(mapOf("code" to JsonPrimitive("123456"))), endpoint.jsonBody())
        }

        @Test
        fun givenConfirmEmailChange_whenPrinted_thenHidesTheCode() {
            assertFalse(endpoint.toString().contains("123456"))
        }
    }

    class ResendEmailChange {
        @Test
        fun givenResendEmailChange_thenPostsWithNoBodyAuthenticated() {
            val endpoint = UserEndpoint.ResendEmailChange

            assertEquals("/v1/users/me/email/resend", endpoint.path)
            assertEquals(HttpMethod.POST, endpoint.method)
            assertTrue(endpoint.requiresAuthentication)
            assertNull(endpoint.body)
        }
    }

    class Events {
        @Test
        fun givenEvents_thenGetsTheStreamAuthenticatedAcceptingEventStream() {
            val endpoint = UserEndpoint.Events

            assertEquals("/v1/users/me/events", endpoint.path)
            assertEquals(HttpMethod.GET, endpoint.method)
            assertNull(endpoint.body)
            assertTrue(endpoint.requiresAuthentication)
            assertEquals("text/event-stream", endpoint.headers["Accept"])
        }
    }

    class Sessions {
        @Test
        fun givenSessions_thenGetsTheListAuthenticated() {
            val endpoint = UserEndpoint.Sessions

            assertEquals("/v1/users/me/sessions", endpoint.path)
            assertEquals(HttpMethod.GET, endpoint.method)
            assertNull(endpoint.body)
            assertTrue(endpoint.requiresAuthentication)
        }
    }

    class LogOutSession {
        @Test
        fun givenLogOutSession_thenPostsToTheSessionIdWithNoBodyAuthenticated() {
            val endpoint = UserEndpoint.LogOutSession("ses_other")

            assertEquals("/v1/users/me/sessions/ses_other/log-out", endpoint.path)
            assertEquals(HttpMethod.POST, endpoint.method)
            assertNull(endpoint.body)
            assertTrue(endpoint.requiresAuthentication)
        }
    }

    class LogOutOtherSessions {
        @Test
        fun givenLogOutOtherSessions_thenPostsWithNoBodyAuthenticated() {
            val endpoint = UserEndpoint.LogOutOtherSessions

            assertEquals("/v1/users/me/sessions/log-out-others", endpoint.path)
            assertEquals(HttpMethod.POST, endpoint.method)
            assertNull(endpoint.body)
            assertTrue(endpoint.requiresAuthentication)
        }
    }

    class Passkeys {
        @Test
        fun givenPasskeys_thenGetsTheListAuthenticatedWithNoBody() {
            val endpoint = UserEndpoint.Passkeys

            assertEquals("/v1/users/me/passkeys", endpoint.path)
            assertEquals(HttpMethod.GET, endpoint.method)
            assertTrue(endpoint.requiresAuthentication)
            assertNull(endpoint.body)
        }
    }
}
