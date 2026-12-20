package com.harness.app.core.services.network.passkey

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.TwoFactorStatus
import com.harness.app.core.services.network.ApiError
import com.harness.app.mock.fixtures.fixture
import com.harness.app.mock.services.network.ApiClientMock
import java.io.IOException
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private val json = Json { ignoreUnknownKeys = true }

private fun errorCode(name: String): String = Json.decodeFromString<Map<String, String>>(fixture(name).decodeToString()).getValue("code")

@RunWith(Enclosed::class)
class PasskeyNetworkServiceTests {

    class TwoFactor {
        @Test
        fun givenPasskeysFixture_whenReadingTheStatus_thenCountsThemAndGetsTheList() = runTest {
            val apiClient = ApiClientMock(fixture("passkeys.json"))

            val status = DefaultPasskeyNetworkService(apiClient, json).twoFactorStatus()

            assertEquals(TwoFactorStatus(passkeyCount = 2), status)
            assertEquals(PasskeyEndpoint.Passkeys, apiClient.endpoints.single())
        }

        @Test
        fun givenAnEmptyList_whenReadingTheStatus_thenTwoFactorIsOff() = runTest {
            val status = DefaultPasskeyNetworkService(ApiClientMock(fixture("passkeys-empty.json")), json).twoFactorStatus()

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
                val service = DefaultPasskeyNetworkService(ApiClientMock(Result.failure(apiError)), json)

                assertEquals("$apiError", expected, runCatching { service.twoFactorStatus() }.exceptionOrNull())
            }
        }

        @Test
        fun givenEach401_whenReadingTheStatus_thenOnlySessionExpiredShowsAsExpired() = runTest {
            val expectations = mapOf(
                ApiError.HttpStatus(401, errorCode("error-session-expired.json")) to AuthError.SessionExpired,
                ApiError.HttpStatus(401, errorCode("error-unauthenticated.json")) to AuthError.SignedOut,
                ApiError.HttpStatus(401, null) to AuthError.SignedOut,
            )
            for ((apiError, expected) in expectations) {
                val service = DefaultPasskeyNetworkService(ApiClientMock(Result.failure(apiError)), json)

                assertEquals("$apiError", expected, runCatching { service.twoFactorStatus() }.exceptionOrNull())
            }
        }

        @Test
        fun givenAnUnreadableBody_whenReadingTheStatus_thenThrowsUnexpected() = runTest {
            val service = DefaultPasskeyNetworkService(ApiClientMock("nope".toByteArray()), json)

            assertEquals(AuthError.Unexpected, runCatching { service.twoFactorStatus() }.exceptionOrNull())
        }
    }
}
