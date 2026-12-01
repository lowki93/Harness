package com.harness.app.core.services.network.auth

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.model.Session
import com.harness.app.core.services.network.ApiError
import com.harness.app.mock.fixtures.fixture
import com.harness.app.mock.services.network.ApiClientMock
import java.io.IOException
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private val json = Json { ignoreUnknownKeys = true }
private val email = Email.parse("ada@example.com")!!
private val password = Password.new("secret123")!!
private val expectedSession = Session(token = "tok_abc123", email = "ada@example.com")

private fun failingClient(error: Exception) = ApiClientMock(Result.failure(error))

@RunWith(Enclosed::class)
class AuthNetworkServiceTests {

    class Success {
        private val apiClient = ApiClientMock(fixture("session.json"))
        private val service = DefaultAuthNetworkService(apiClient, json)

        @Test
        fun givenSessionFixture_whenSigningUp_thenReturnsTheSessionAndSendsSignUp() = runTest {
            val session = service.signUp(email, password)

            assertEquals(expectedSession, session)
            assertEquals("/v1/auth/sign-up", apiClient.endpoints.single().path)
        }

        @Test
        fun givenSessionFixture_whenLoggingIn_thenReturnsTheSessionAndSendsLogIn() = runTest {
            val session = service.logIn(email, "secret123")

            assertEquals(expectedSession, session)
            assertEquals("/v1/auth/log-in", apiClient.endpoints.single().path)
        }

        @Test
        fun givenNoContent_whenLoggingOut_thenSendsLogOut() = runTest {
            val apiClient = ApiClientMock()

            DefaultAuthNetworkService(apiClient, json).logOut()

            assertEquals(AuthEndpoint.LogOut, apiClient.endpoints.single())
        }
    }

    class ErrorCodes {
        @Test
        fun givenEachErrorFixture_whenSigningUp_thenThrowsTheMatchingAuthError() = runTest {
            val expectations = mapOf(
                ApiError.HttpStatus(400, "invalid_input") to AuthError.InvalidInput,
                ApiError.HttpStatus(409, "email_taken") to AuthError.EmailTaken,
                ApiError.HttpStatus(429, "too_many_attempts") to AuthError.TooManyAttempts,
                ApiError.HttpStatus(401, "unauthenticated") to AuthError.InvalidCredentials,
                ApiError.HttpStatus(401, "session_expired") to AuthError.SessionExpired,
                ApiError.HttpStatus(500, null) to AuthError.Unexpected,
                ApiError.HttpStatus(500, "internal_error") to AuthError.Unexpected,
                ApiError.InvalidUrl to AuthError.Unexpected,
            )
            for ((apiError, expected) in expectations) {
                val service = DefaultAuthNetworkService(failingClient(apiError), json)

                val error = runCatching { service.signUp(email, password) }.exceptionOrNull()

                assertEquals("$apiError", expected, error)
            }
        }

        @Test
        fun givenWrongCredentials_whenLoggingIn_thenThrowsInvalidCredentials() = runTest {
            val service = DefaultAuthNetworkService(failingClient(ApiError.HttpStatus(401, "unauthenticated")), json)

            val error = runCatching { service.logIn(email, "wrong") }.exceptionOrNull()

            assertEquals(AuthError.InvalidCredentials, error)
        }
    }

    class Failures {
        @Test
        fun givenTransportFailure_whenSigningUp_thenThrowsTransport() = runTest {
            val service = DefaultAuthNetworkService(failingClient(ApiError.Transport(IOException("offline"))), json)

            val error = runCatching { service.signUp(email, password) }.exceptionOrNull()

            assertEquals(AuthError.Transport, error)
        }

        @Test
        fun givenMalformedBody_whenLoggingIn_thenThrowsUnexpected() = runTest {
            val service = DefaultAuthNetworkService(ApiClientMock("""{"token":1}""".toByteArray()), json)

            val error = runCatching { service.logIn(email, "secret123") }.exceptionOrNull()

            assertEquals(AuthError.Unexpected, error)
        }

        @Test
        fun givenTransportFailure_whenLoggingOut_thenThrowsTransport() = runTest {
            val service = DefaultAuthNetworkService(failingClient(ApiError.Transport(IOException("offline"))), json)

            val error = runCatching { service.logOut() }.exceptionOrNull()

            assertEquals(AuthError.Transport, error)
        }

        @Test
        fun givenCancellation_whenLoggingIn_thenRethrowsCancellation() = runTest {
            val service = DefaultAuthNetworkService(failingClient(CancellationException("cancelled")), json)

            val error = runCatching { service.logIn(email, "secret123") }.exceptionOrNull()

            assertTrue(error is CancellationException)
        }
    }
}
