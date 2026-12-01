package com.harness.app.core.services.network.user

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.User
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
class UserNetworkServiceTests {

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
}
