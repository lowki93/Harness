package com.harness.app.core.services.network.auth

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.model.PendingPasswordReset
import com.harness.app.core.model.PendingSecondFactor
import com.harness.app.core.model.PendingVerification
import com.harness.app.core.model.Session
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.services.network.ApiConfiguration
import com.harness.app.core.services.network.ApiError
import com.harness.app.core.services.network.DefaultApiClient
import com.harness.app.mock.fixtures.fixture
import com.harness.app.mock.services.network.ApiClientMock
import com.harness.app.mock.services.network.HttpSessionMock
import com.harness.app.mock.services.network.TokenProviderMock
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
private val expectedPending = PendingVerification(email = "ada@example.com", token = "vtok_abc123")
private val code = VerificationCode.parse("123456")!!

private fun failingClient(error: Exception) = ApiClientMock(Result.failure(error))

private val expectedPendingReset = PendingPasswordReset(email = "ada@example.com", token = "rtok_abc123")

@RunWith(Enclosed::class)
class AuthNetworkServiceTests {

    class PasswordReset {
        @Test
        fun givenResetFixtureWith202_whenRequesting_thenReturnsThePendingResetWithTheEmailAndSendsTheRequest() = runTest {
            val apiClient = ApiClientMock(fixture("password-reset.json"), statusCode = 202)

            val pending = DefaultAuthNetworkService(apiClient, json).requestPasswordReset(email)

            assertEquals(expectedPendingReset, pending)
            assertEquals("/v1/auth/password-reset", apiClient.endpoints.single().path)
        }

        @Test
        fun givenSessionFixture_whenConfirming_thenReturnsTheSessionAndSendsConfirm() = runTest {
            val apiClient = ApiClientMock(fixture("session.json"))

            val result = DefaultAuthNetworkService(apiClient, json).resetPassword("rtok_abc123", code, password)

            assertEquals(PasswordResetNetworkResult.SignedIn(expectedSession), result)
            assertEquals("/v1/auth/password-reset/confirm", apiClient.endpoints.single().path)
        }

        @Test
        fun givenNoContent_whenConfirming_thenReturnsPasswordChangedWithNoSession() = runTest {
            val apiClient = ApiClientMock(statusCode = 204)

            val result = DefaultAuthNetworkService(apiClient, json).resetPassword("rtok_abc123", code, password)

            assertEquals(PasswordResetNetworkResult.PasswordChanged, result)
        }

        @Test
        fun givenCodeErrorFixtures_whenConfirming_thenThrowsIncorrectCodeAndCodeExpired() = runTest {
            val expectations = mapOf(
                "error-incorrect-code.json" to AuthError.IncorrectCode,
                "error-code-expired.json" to AuthError.CodeExpired,
            )
            for ((name, expected) in expectations) {
                val client = DefaultApiClient(
                    ApiConfiguration("http://10.0.2.2:3000"),
                    HttpSessionMock(statusCode = 400, body = fixture(name)),
                    TokenProviderMock(),
                    "Harness-Android/1.0",
                )

                val error = runCatching { DefaultAuthNetworkService(client, json).resetPassword("rtok_abc123", code, password) }
                    .exceptionOrNull()

                assertEquals(name, expected, error)
            }
        }

        @Test
        fun givenSendCap_whenRequesting_thenThrowsTooManyAttempts() = runTest {
            val service = DefaultAuthNetworkService(failingClient(ApiError.HttpStatus(429, "too_many_attempts")), json)

            assertEquals(AuthError.TooManyAttempts, runCatching { service.requestPasswordReset(email) }.exceptionOrNull())
        }

        @Test
        fun givenTransportFailure_whenConfirming_thenThrowsTransport() = runTest {
            val service = DefaultAuthNetworkService(failingClient(ApiError.Transport(IOException("offline"))), json)

            assertEquals(AuthError.Transport, runCatching { service.resetPassword("t", code, password) }.exceptionOrNull())
        }

        @Test
        fun givenMalformedBody_whenRequesting_thenThrowsUnexpected() = runTest {
            val service = DefaultAuthNetworkService(ApiClientMock("""{"resetToken":1}""".toByteArray(), statusCode = 202), json)

            assertEquals(AuthError.Unexpected, runCatching { service.requestPasswordReset(email) }.exceptionOrNull())
        }
    }

    class Success {
        private val apiClient = ApiClientMock(fixture("session.json"))
        private val service = DefaultAuthNetworkService(apiClient, json)

        @Test
        fun givenVerificationFixtureWith201_whenSigningUp_thenReturnsVerificationRequiredAndSendsSignUp() = runTest {
            val apiClient = ApiClientMock(fixture("verification-required.json"), statusCode = 201)

            val result = DefaultAuthNetworkService(apiClient, json).signUp(email, password)

            assertEquals(AuthNetworkResult.VerificationRequired(expectedPending), result)
            assertEquals("/v1/auth/sign-up", apiClient.endpoints.single().path)
        }

        @Test
        fun givenSessionFixture_whenLoggingIn_thenReturnsTheSessionAndSendsLogIn() = runTest {
            val result = service.logIn(email, "secret123")

            assertEquals(AuthNetworkResult.SignedIn(expectedSession), result)
            assertEquals("/v1/auth/log-in", apiClient.endpoints.single().path)
        }

        @Test
        fun givenVerificationFixtureWith202_whenLoggingIn_thenReturnsVerificationRequired() = runTest {
            val apiClient = ApiClientMock(fixture("verification-required.json"), statusCode = 202)

            val result = DefaultAuthNetworkService(apiClient, json).logIn(email, "secret123")

            assertEquals(AuthNetworkResult.VerificationRequired(expectedPending), result)
        }

        @Test
        fun givenSessionFixture_whenVerifying_thenReturnsTheSessionAndSendsVerify() = runTest {
            val apiClient = ApiClientMock(fixture("session.json"))

            val session = DefaultAuthNetworkService(apiClient, json).verify("vtok_abc123", code)

            assertEquals(expectedSession, session)
            assertEquals("/v1/auth/verify", apiClient.endpoints.single().path)
        }

        @Test
        fun givenNoContent_whenResending_thenSendsResend() = runTest {
            val apiClient = ApiClientMock(statusCode = 204)

            DefaultAuthNetworkService(apiClient, json).resendVerification("vtok_abc123")

            assertEquals("/v1/auth/verification/resend", apiClient.endpoints.single().path)
        }

        @Test
        fun givenNoContent_whenLoggingOut_thenSendsLogOut() = runTest {
            val apiClient = ApiClientMock()

            DefaultAuthNetworkService(apiClient, json).logOut()

            assertEquals(AuthEndpoint.LogOut, apiClient.endpoints.single())
        }
    }

    class SecondFactor {
        private val expectedStep = PendingSecondFactor(token = "sftok_abc123")

        @Test
        fun givenSecondFactorFixtureWith202_whenLoggingIn_thenReturnsSecondFactorRequired() = runTest {
            val apiClient = ApiClientMock(fixture("second-factor-required.json"), statusCode = 202)

            val result = DefaultAuthNetworkService(apiClient, json).logIn(email, "secret123")

            assertEquals(AuthNetworkResult.SecondFactorRequired(expectedStep), result)
        }

        @Test
        fun givenNoContent_whenSendingTheEmailCode_thenSendsItWithTheToken() = runTest {
            val apiClient = ApiClientMock(statusCode = 204)

            DefaultAuthNetworkService(apiClient, json).sendSecondFactorEmailCode("sftok_abc123")

            assertEquals("/v1/auth/second-factor/email-code", apiClient.endpoints.single().path)
        }

        @Test
        fun givenOk_whenCheckingTheSecondFactor_thenAsksThePasskeyOptionsWithTheToken() = runTest {
            val apiClient = ApiClientMock(statusCode = 200)

            DefaultAuthNetworkService(apiClient, json).checkSecondFactor("sftok_abc123")

            assertEquals("/v1/auth/second-factor/passkey/options", apiClient.endpoints.single().path)
        }

        @Test
        fun givenSessionFixture_whenVerifyingTheEmailCode_thenReturnsTheSession() = runTest {
            val apiClient = ApiClientMock(fixture("session.json"))

            val session = DefaultAuthNetworkService(apiClient, json).verifySecondFactorEmailCode("sftok_abc123", code)

            assertEquals(expectedSession, session)
            assertEquals("/v1/auth/second-factor/email-code/verify", apiClient.endpoints.single().path)
        }

        @Test
        fun givenSessionFixture_whenExchangingTheHandoff_thenReturnsTheSession() = runTest {
            val apiClient = ApiClientMock(fixture("session.json"))

            val session = DefaultAuthNetworkService(apiClient, json).exchangeHandoff("sftok_abc123", "hand_abc123")

            assertEquals(expectedSession, session)
            assertEquals("/v1/auth/second-factor/handoff", apiClient.endpoints.single().path)
        }

        @Test
        fun givenTheSecondFactorErrorCodes_whenCalling_thenThrowsTheMatchingAuthError() = runTest {
            val expectations = mapOf(
                ApiError.HttpStatus(400, "passkey_rejected") to AuthError.PasskeyRejected,
                ApiError.HttpStatus(400, "code_expired") to AuthError.CodeExpired,
                ApiError.HttpStatus(400, "incorrect_code") to AuthError.IncorrectCode,
                ApiError.HttpStatus(429, "too_many_attempts") to AuthError.TooManyAttempts,
            )
            for ((apiError, expected) in expectations) {
                val service = DefaultAuthNetworkService(failingClient(apiError), json)

                assertEquals(expected, runCatching { service.exchangeHandoff("sftok_abc123", "hand_abc123") }.exceptionOrNull())
                assertEquals(expected, runCatching { service.verifySecondFactorEmailCode("sftok_abc123", code) }.exceptionOrNull())
                assertEquals(expected, runCatching { service.sendSecondFactorEmailCode("sftok_abc123") }.exceptionOrNull())
                assertEquals(expected, runCatching { service.checkSecondFactor("sftok_abc123") }.exceptionOrNull())
            }
        }

        @Test
        fun givenThePasskeyRejectedFixture_whenExchangingTheHandoff_thenThrowsPasskeyRejected() = runTest {
            val client = DefaultApiClient(
                ApiConfiguration("http://10.0.2.2:3000"),
                HttpSessionMock(statusCode = 400, body = fixture("error-passkey-rejected.json")),
                TokenProviderMock(),
                "Harness-Android/1.0",
            )

            val error = runCatching { DefaultAuthNetworkService(client, json).exchangeHandoff("sftok_abc123", "hand_abc123") }.exceptionOrNull()

            assertEquals(AuthError.PasskeyRejected, error)
        }

        @Test
        fun givenAnUnreadableBody_whenExchangingTheHandoff_thenThrowsUnexpected() = runTest {
            val service = DefaultAuthNetworkService(ApiClientMock("nope".toByteArray()), json)

            assertEquals(AuthError.Unexpected, runCatching { service.exchangeHandoff("sftok_abc123", "hand_abc123") }.exceptionOrNull())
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
        fun givenCodeErrorFixtures_whenVerifying_thenThrowsIncorrectCodeAndCodeExpired() = runTest {
            val expectations = mapOf(
                "error-incorrect-code.json" to AuthError.IncorrectCode,
                "error-code-expired.json" to AuthError.CodeExpired,
            )
            for ((name, expected) in expectations) {
                val client = DefaultApiClient(
                    ApiConfiguration("http://10.0.2.2:3000"),
                    HttpSessionMock(statusCode = 400, body = fixture(name)),
                    TokenProviderMock(),
                    "Harness-Android/1.0",
                )

                val error = runCatching { DefaultAuthNetworkService(client, json).verify("vtok_abc123", code) }.exceptionOrNull()

                assertEquals(name, expected, error)
            }
        }

        @Test
        fun givenStaleToken_whenVerifyingOrResending_thenThrowsInvalidCredentials() = runTest {
            val service = DefaultAuthNetworkService(failingClient(ApiError.HttpStatus(401, "unauthenticated")), json)

            assertEquals(AuthError.InvalidCredentials, runCatching { service.verify("t", code) }.exceptionOrNull())
            assertEquals(AuthError.InvalidCredentials, runCatching { service.resendVerification("t") }.exceptionOrNull())
        }

        @Test
        fun givenSendCap_whenResending_thenThrowsTooManyAttempts() = runTest {
            val service = DefaultAuthNetworkService(failingClient(ApiError.HttpStatus(429, "too_many_attempts")), json)

            assertEquals(AuthError.TooManyAttempts, runCatching { service.resendVerification("t") }.exceptionOrNull())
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
