@file:OptIn(ExperimentalCoroutinesApi::class)

package com.harness.app.core.repository

import com.harness.app.app.auth.AuthLink
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.AuthOutcome
import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.model.PendingPasswordReset
import com.harness.app.core.model.PendingVerification
import com.harness.app.core.model.PendingSecondFactor
import com.harness.app.core.model.Session
import com.harness.app.core.model.SignOutReason
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.services.network.auth.AuthNetworkResult
import com.harness.app.core.services.network.auth.PasswordResetNetworkResult
import com.harness.app.mock.services.network.AuthNetworkServiceMock
import com.harness.app.mock.services.network.AuthNetworkServiceMock.Call
import com.harness.app.mock.services.storage.SessionStorageMock
import java.io.IOException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.withTimeoutOrNull
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private val email = Email.parse("ada@example.com")!!
private val password = Password.new("secret123")!!
private val expectedSession = Session("tok_abc123", "ada@example.com")
private val pending = PendingVerification(email = "ada@example.com", token = "vtok_abc123")
private val code = VerificationCode.parse("123456")!!
private val verificationRequired = Result.success<AuthNetworkResult>(AuthNetworkResult.VerificationRequired(pending))

private val pendingReset = PendingPasswordReset(email = "ada@example.com", token = "rtok_abc123")
private val newPassword = Password.new("newsecret1")!!

private val expectedStep = PendingSecondFactor(token = "sftok_abc123")
private val secondFactorRequired = Result.success<AuthNetworkResult>(AuthNetworkResult.SecondFactorRequired(expectedStep))
private const val webOrigin = "https://harness-staging.kevinbudain.fr"

@RunWith(Enclosed::class)
class AuthRepositoryTests {

    class SecondFactor {
        private val storage = SessionStorageMock()

        private fun repository(network: AuthNetworkServiceMock = AuthNetworkServiceMock(result = secondFactorRequired)) =
            DefaultAuthRepository(network, storage, webBaseUrl = { webOrigin })

        @Test
        fun givenASecondFactorAnswer_whenLoggingIn_thenReturnsItSavesNoSessionAndKeepsTheStepInMemory() = runTest {
            val repository = repository()

            val outcome = repository.logIn(email, "secret123")

            assertEquals(AuthOutcome.SecondFactorRequired, outcome)
            assertNull(storage.session)
            assertTrue(repository.hasPendingSecondFactor)
            assertNull(repository.pendingVerification)
        }

        @Test
        fun givenANewRepository_thenThereIsNoPendingSecondFactorAndNoPasskeyUrl() = runTest {
            val repository = repository()

            assertFalse(repository.hasPendingSecondFactor)
            assertNull(repository.passkeyUrl())
        }

        @Test
        fun givenAPendingStep_thenThePasskeyUrlIsTheWebMobilePageWithTheTokenInTheFragment() = runTest {
            val repository = repository()
            repository.logIn(email, "secret123")

            assertEquals("$webOrigin/second-factor/mobile#token=sftok_abc123", repository.passkeyUrl())
        }

        @Test
        fun givenAPendingStep_whenSendingTheEmailCode_thenSendsItWithTheTokenAndKeepsTheStep() = runTest {
            val network = AuthNetworkServiceMock(result = secondFactorRequired)
            val repository = repository(network)
            repository.logIn(email, "secret123")

            repository.sendSecondFactorEmailCode()

            assertEquals(Call.SendSecondFactorEmailCode("sftok_abc123"), network.calls.last())
            assertTrue(repository.hasPendingSecondFactor)
        }

        @Test
        fun givenALiveStep_whenChecking_thenAsksTheServerAndKeepsTheStep() = runTest {
            val network = AuthNetworkServiceMock(result = secondFactorRequired)
            val repository = repository(network)
            repository.logIn(email, "secret123")

            repository.checkSecondFactor()

            assertEquals(Call.CheckSecondFactor("sftok_abc123"), network.calls.last())
            assertTrue(repository.hasPendingSecondFactor)
            assertNull(repository.logInNotice.value)
        }

        @Test
        fun givenARightEmailCode_whenVerifying_thenSavesTheSessionAndEndsTheStep() = runTest {
            val network = AuthNetworkServiceMock(result = secondFactorRequired)
            val repository = repository(network)
            repository.logIn(email, "secret123")

            repository.verifySecondFactorEmailCode(code)

            assertEquals(Call.VerifySecondFactorEmailCode("sftok_abc123", "123456"), network.calls.last())
            assertEquals(expectedSession, storage.session)
            assertFalse(repository.hasPendingSecondFactor)
        }

        @Test
        fun givenAHandoffCode_whenCompletingThePasskey_thenExchangesItWithTheHeldTokenSavesTheSessionAndEndsTheStep() = runTest {
            val network = AuthNetworkServiceMock(result = secondFactorRequired)
            val repository = repository(network)
            repository.logIn(email, "secret123")

            repository.completePasskey("hand_abc123")

            assertEquals(Call.ExchangeHandoff("sftok_abc123", "hand_abc123"), network.calls.last())
            assertEquals(expectedSession, storage.session)
            assertFalse(repository.hasPendingSecondFactor)
        }

        @Test
        fun givenNoPendingStep_whenAnySecondFactorCall_thenThrowsSignedOutAndSendsNothing() = runTest {
            val network = AuthNetworkServiceMock()
            val repository = repository(network)

            assertEquals(AuthError.SignedOut, runCatching { repository.sendSecondFactorEmailCode() }.exceptionOrNull())
            assertEquals(AuthError.SignedOut, runCatching { repository.checkSecondFactor() }.exceptionOrNull())
            assertEquals(AuthError.SignedOut, runCatching { repository.verifySecondFactorEmailCode(code) }.exceptionOrNull())
            assertEquals(AuthError.SignedOut, runCatching { repository.completePasskey("hand_abc123") }.exceptionOrNull())
            assertTrue(network.calls.isEmpty())
        }

        @Test
        fun givenAFailedExchange_whenCompletingThePasskey_thenRethrowsAndKeepsTheStep() = runTest {
            for (failure in listOf(AuthError.PasskeyRejected, AuthError.Transport, AuthError.Unexpected, AuthError.TooManyAttempts)) {
                val network = AuthNetworkServiceMock(result = secondFactorRequired).apply { secondFactorError = failure }
                val repository = repository(network)
                repository.logIn(email, "secret123")

                assertEquals(failure, runCatching { repository.completePasskey("hand_abc123") }.exceptionOrNull())
                assertTrue(repository.hasPendingSecondFactor)
                assertNull(repository.logInNotice.value)
            }
        }

        @Test
        fun givenAWrongEmailCode_whenVerifying_thenRethrowsAndKeepsTheStep() = runTest {
            val network = AuthNetworkServiceMock(result = secondFactorRequired).apply { secondFactorError = AuthError.IncorrectCode }
            val repository = repository(network)
            repository.logIn(email, "secret123")

            assertEquals(AuthError.IncorrectCode, runCatching { repository.verifySecondFactorEmailCode(code) }.exceptionOrNull())
            assertTrue(repository.hasPendingSecondFactor)
        }

        @Test
        fun givenCodeExpiredOnAnySecondFactorCall_thenEndsTheStepAndLeavesTheExpiredNotice() = runTest {
            val calls = listOf<suspend (AuthRepository) -> Unit>(
                { it.sendSecondFactorEmailCode() },
                { it.checkSecondFactor() },
                { it.verifySecondFactorEmailCode(code) },
                { it.completePasskey("hand_abc123") },
            )
            for (call in calls) {
                val network = AuthNetworkServiceMock(result = secondFactorRequired).apply { secondFactorError = AuthError.CodeExpired }
                val repository = repository(network)
                repository.logIn(email, "secret123")

                assertEquals(AuthError.CodeExpired, runCatching { call(repository) }.exceptionOrNull())
                assertFalse(repository.hasPendingSecondFactor)
                assertNull(repository.passkeyUrl())
                assertEquals(SignOutReason.SecondFactorExpired, repository.logInNotice.value)
            }
        }

        @Test
        fun givenAPendingStep_whenDropping_thenTheStepGoesWithNoNotice() = runTest {
            val repository = repository()
            repository.logIn(email, "secret123")

            repository.dropSecondFactor()

            assertFalse(repository.hasPendingSecondFactor)
            assertNull(repository.logInNotice.value)
        }

        @Test
        fun givenALogInNotice_whenConsuming_thenItIsReadOnce() = runTest {
            val network = AuthNetworkServiceMock(result = secondFactorRequired).apply { secondFactorError = AuthError.CodeExpired }
            val repository = repository(network)
            repository.logIn(email, "secret123")
            runCatching { repository.sendSecondFactorEmailCode() }

            repository.consumeLogInNotice()

            assertNull(repository.logInNotice.value)
        }

        @Test
        fun givenStorageFailure_whenCompletingThePasskey_thenThrowsUnexpected() = runTest {
            storage.saveError = IOException("disk full")
            val repository = repository()
            repository.logIn(email, "secret123")

            assertEquals(AuthError.Unexpected, runCatching { repository.completePasskey("hand_abc123") }.exceptionOrNull())
        }

        @Test
        fun givenAVerificationAnswer_whenLoggingIn_thenThereIsNoSecondFactorStep() = runTest {
            val network = AuthNetworkServiceMock(result = verificationRequired)
            val repository = DefaultAuthRepository(network, storage, webBaseUrl = { webOrigin })
            repository.logIn(email, "secret123")

            assertFalse(repository.hasPendingSecondFactor)
            assertEquals(pending, repository.pendingVerification)
        }

        @Test
        fun givenTheStep_whenPrinted_thenHidesTheToken() {
            assertFalse(expectedStep.toString().contains("sftok_abc123"))
        }
    }

    class PasswordReset {
        private val storage = SessionStorageMock()

        @Test
        fun givenNothingRequested_thenThereIsNoPendingReset() {
            assertNull(DefaultAuthRepository(AuthNetworkServiceMock(), storage).pendingPasswordReset)
        }

        @Test
        fun givenARequest_thenKeepsThePendingResetInMemoryAndSendsTheEmail() = runTest {
            val network = AuthNetworkServiceMock()
            val repository = DefaultAuthRepository(network, storage)

            repository.requestPasswordReset(email)

            assertEquals(pendingReset, repository.pendingPasswordReset)
            assertEquals(listOf(Call.RequestPasswordReset("ada@example.com")), network.calls)
            assertNull(storage.session)
        }

        @Test
        fun givenAPendingReset_whenRequestingAgain_thenTheNewTokenReplacesTheOldOne() = runTest {
            val second = PendingPasswordReset("ada@example.com", "rtok_second")
            val network = AuthNetworkServiceMock()
            val repository = DefaultAuthRepository(network, storage)
            repository.requestPasswordReset(email)
            network.requestResetResult = Result.success(second)

            repository.requestPasswordReset(email)

            assertEquals(second, repository.pendingPasswordReset)
        }

        @Test
        fun givenAPendingReset_whenARequestFails_thenKeepsThePendingResetAndRethrows() = runTest {
            val network = AuthNetworkServiceMock()
            val repository = DefaultAuthRepository(network, storage)
            repository.requestPasswordReset(email)
            network.requestResetResult = Result.failure(AuthError.TooManyAttempts)

            val error = runCatching { repository.requestPasswordReset(email) }.exceptionOrNull()

            assertEquals(AuthError.TooManyAttempts, error)
            assertEquals(pendingReset, repository.pendingPasswordReset)
        }

        @Test
        fun givenAPendingReset_whenResetting_thenStoresTheSessionAndDropsThePendingReset() = runTest {
            val network = AuthNetworkServiceMock()
            val repository = DefaultAuthRepository(network, storage)
            repository.requestPasswordReset(email)

            val outcome = repository.resetPassword(code, newPassword)

            assertEquals(AuthOutcome.SignedIn, outcome)
            assertEquals(expectedSession, storage.session)
            assertNull(repository.pendingPasswordReset)
            assertEquals(Call.ResetPassword("rtok_abc123", "123456", "newsecret1"), network.calls.last())
        }

        @Test
        fun givenAUserWithTwoFactor_whenResetting_thenSavesNoSessionDropsThePendingResetAndLeavesALogInNotice() = runTest {
            val network = AuthNetworkServiceMock(resetResult = Result.success(PasswordResetNetworkResult.PasswordChanged))
            val repository = DefaultAuthRepository(network, storage)
            repository.requestPasswordReset(email)

            val outcome = repository.resetPassword(code, newPassword)

            assertEquals(AuthOutcome.PasswordChanged, outcome)
            assertNull(storage.session)
            assertNull(repository.pendingPasswordReset)
            assertEquals(SignOutReason.PasswordReset, repository.logInNotice.value)
        }

        @Test
        fun givenAWrongCode_whenResetting_thenRethrowsKeepsThePendingResetAndStoresNothing() = runTest {
            val repository = DefaultAuthRepository(
                AuthNetworkServiceMock(sessionResult = Result.failure(AuthError.IncorrectCode)),
                storage,
            )
            repository.requestPasswordReset(email)

            val error = runCatching { repository.resetPassword(code, newPassword) }.exceptionOrNull()

            assertEquals(AuthError.IncorrectCode, error)
            assertEquals(pendingReset, repository.pendingPasswordReset)
            assertNull(storage.session)
        }

        @Test
        fun givenNoPendingReset_whenResetting_thenThrowsSignedOutAndSendsNothing() = runTest {
            val network = AuthNetworkServiceMock()

            val error = runCatching { DefaultAuthRepository(network, storage).resetPassword(code, newPassword) }.exceptionOrNull()

            assertEquals(AuthError.SignedOut, error)
            assertTrue(network.calls.isEmpty())
        }

        @Test
        fun givenStorageFailure_whenResetting_thenThrowsUnexpected() = runTest {
            storage.saveError = IOException("disk full")
            val repository = DefaultAuthRepository(AuthNetworkServiceMock(), storage)
            repository.requestPasswordReset(email)

            val error = runCatching { repository.resetPassword(code, newPassword) }.exceptionOrNull()

            assertEquals(AuthError.Unexpected, error)
        }

        @Test
        fun givenASuggestedEmail_thenItIsHandedToTheResetScreen() {
            val repository = DefaultAuthRepository(AuthNetworkServiceMock(), storage)

            repository.suggestResetEmail("ada@example.com")

            assertEquals("ada@example.com", repository.resetEmailSuggestion)
        }

        @Test
        fun givenAPendingResetAndASuggestion_whenDropping_thenBothGo() = runTest {
            val repository = DefaultAuthRepository(AuthNetworkServiceMock(), storage)
            repository.suggestResetEmail("ada@example.com")
            repository.requestPasswordReset(email)

            repository.dropPasswordReset()

            assertNull(repository.pendingPasswordReset)
            assertEquals("", repository.resetEmailSuggestion)
        }
    }

    class SignUp {
        private val storage = SessionStorageMock()

        @Test
        fun givenSuccess_whenSigningUp_thenStoresTheSession() = runTest {
            val network = AuthNetworkServiceMock()

            DefaultAuthRepository(network, storage).signUp(email, password)

            assertEquals(expectedSession, storage.session)
            assertEquals(listOf(Call.SignUp("ada@example.com", "secret123")), network.calls)
        }

        @Test
        fun givenServiceFailure_whenSigningUp_thenRethrowsAndStoresNothing() = runTest {
            val repository = DefaultAuthRepository(AuthNetworkServiceMock(Result.failure(AuthError.EmailTaken)), storage)

            val error = runCatching { repository.signUp(email, password) }.exceptionOrNull()

            assertEquals(AuthError.EmailTaken, error)
            assertNull(storage.session)
        }

        @Test
        fun givenStorageFailure_whenSigningUp_thenThrowsUnexpected() = runTest {
            storage.saveError = IOException("disk full")

            val error = runCatching { DefaultAuthRepository(AuthNetworkServiceMock(), storage).signUp(email, password) }
                .exceptionOrNull()

            assertEquals(AuthError.Unexpected, error)
        }
    }

    class VerificationRequired {
        private val storage = SessionStorageMock()

        @Test
        fun givenVerificationRequired_whenSigningUp_thenReturnsItSavesNoSessionAndKeepsThePendingVerification() = runTest {
            val repository = DefaultAuthRepository(AuthNetworkServiceMock(result = verificationRequired), storage)

            val outcome = repository.signUp(email, password)

            assertEquals(AuthOutcome.VerificationRequired("ada@example.com"), outcome)
            assertNull(storage.session)
            assertEquals(pending, repository.pendingVerification)
        }

        @Test
        fun givenVerificationRequired_whenLoggingIn_thenReturnsItSavesNoSessionAndKeepsThePendingVerification() = runTest {
            val repository = DefaultAuthRepository(AuthNetworkServiceMock(result = verificationRequired), storage)

            val outcome = repository.logIn(email, "secret123")

            assertEquals(AuthOutcome.VerificationRequired("ada@example.com"), outcome)
            assertNull(storage.session)
            assertEquals(pending, repository.pendingVerification)
        }

        @Test
        fun givenANewRepository_thenThereIsNoPendingVerification() {
            assertNull(DefaultAuthRepository(AuthNetworkServiceMock(), storage).pendingVerification)
        }
    }

    class Verify {
        private val storage = SessionStorageMock()
        private val network = AuthNetworkServiceMock(result = verificationRequired)
        private val repository = DefaultAuthRepository(network, storage)

        private suspend fun pendingRepository(network: AuthNetworkServiceMock): DefaultAuthRepository =
            DefaultAuthRepository(network, storage).also { it.logIn(email, "secret123") }

        @Test
        fun givenARightCode_whenVerifying_thenSavesTheSessionAndDropsThePendingVerification() = runTest {
            val repository = pendingRepository(network)

            repository.verify(code)

            assertEquals(expectedSession, storage.session)
            assertNull(repository.pendingVerification)
            assertEquals(Call.Verify("vtok_abc123", "123456"), network.calls.last())
        }

        @Test
        fun givenNoPendingVerification_whenVerifying_thenThrowsSignedOutAndSendsNothing() = runTest {
            val error = runCatching { repository.verify(code) }.exceptionOrNull()

            assertEquals(AuthError.SignedOut, error)
            assertTrue(network.calls.isEmpty())
        }

        @Test
        fun givenAStaleToken_whenVerifying_thenThrowsSignedOutAndDropsThePendingVerification() = runTest {
            val stale = AuthNetworkServiceMock(
                sessionResult = Result.failure(AuthError.InvalidCredentials),
                result = verificationRequired,
            )
            val repository = pendingRepository(stale)

            val error = runCatching { repository.verify(code) }.exceptionOrNull()

            assertEquals(AuthError.SignedOut, error)
            assertNull(repository.pendingVerification)
            assertNull(storage.session)
        }

        @Test
        fun givenAnIncorrectCode_whenVerifying_thenRethrowsAndKeepsThePendingVerification() = runTest {
            val wrong = AuthNetworkServiceMock(sessionResult = Result.failure(AuthError.IncorrectCode), result = verificationRequired)
            val repository = pendingRepository(wrong)

            val error = runCatching { repository.verify(code) }.exceptionOrNull()

            assertEquals(AuthError.IncorrectCode, error)
            assertEquals(pending, repository.pendingVerification)
            assertNull(storage.session)
        }

        @Test
        fun givenStorageFailure_whenVerifying_thenThrowsUnexpected() = runTest {
            val repository = pendingRepository(network)
            storage.saveError = IOException("disk full")

            val error = runCatching { repository.verify(code) }.exceptionOrNull()

            assertEquals(AuthError.Unexpected, error)
        }
    }

    class Resend {
        private val storage = SessionStorageMock()

        @Test
        fun givenAPendingVerification_whenResending_thenCallsTheApiAndKeepsIt() = runTest {
            val network = AuthNetworkServiceMock(result = verificationRequired)
            val repository = DefaultAuthRepository(network, storage).also { it.logIn(email, "secret123") }

            repository.resendVerification()

            assertEquals(Call.ResendVerification("vtok_abc123"), network.calls.last())
            assertEquals(pending, repository.pendingVerification)
        }

        @Test
        fun givenNoPendingVerification_whenResending_thenThrowsSignedOutAndSendsNothing() = runTest {
            val network = AuthNetworkServiceMock()

            val error = runCatching { DefaultAuthRepository(network, storage).resendVerification() }.exceptionOrNull()

            assertEquals(AuthError.SignedOut, error)
            assertTrue(network.calls.isEmpty())
        }

        @Test
        fun givenAStaleToken_whenResending_thenThrowsSignedOutAndDropsThePendingVerification() = runTest {
            val network = AuthNetworkServiceMock(
                result = verificationRequired,
                resendResult = Result.failure(AuthError.InvalidCredentials),
            )
            val repository = DefaultAuthRepository(network, storage).also { it.logIn(email, "secret123") }

            val error = runCatching { repository.resendVerification() }.exceptionOrNull()

            assertEquals(AuthError.SignedOut, error)
            assertNull(repository.pendingVerification)
        }

        @Test
        fun givenTheSendCap_whenResending_thenRethrowsAndKeepsThePendingVerification() = runTest {
            val network = AuthNetworkServiceMock(
                result = verificationRequired,
                resendResult = Result.failure(AuthError.TooManyAttempts),
            )
            val repository = DefaultAuthRepository(network, storage).also { it.logIn(email, "secret123") }

            val error = runCatching { repository.resendVerification() }.exceptionOrNull()

            assertEquals(AuthError.TooManyAttempts, error)
            assertEquals(pending, repository.pendingVerification)
        }
    }

    class LogIn {
        private val storage = SessionStorageMock()

        @Test
        fun givenSuccess_whenLoggingIn_thenStoresTheSession() = runTest {
            val network = AuthNetworkServiceMock()

            DefaultAuthRepository(network, storage).logIn(email, "any password")

            assertEquals(expectedSession, storage.session)
            assertEquals(listOf(Call.LogIn("ada@example.com", "any password")), network.calls)
        }

        @Test
        fun givenWrongCredentials_whenLoggingIn_thenThrowsInvalidCredentialsAndStoresNothing() = runTest {
            val network = AuthNetworkServiceMock(Result.failure(AuthError.InvalidCredentials))

            val error = runCatching { DefaultAuthRepository(network, storage).logIn(email, "wrong") }.exceptionOrNull()

            assertEquals(AuthError.InvalidCredentials, error)
            assertNull(storage.session)
        }

        @Test
        fun givenLogOutWhileLogInIsInFlight_whenTheResponseArrives_thenNothingIsSaved() = runTest {
            val network = AuthNetworkServiceMock().apply { gate = CompletableDeferred() }
            val repository = DefaultAuthRepository(network, storage)
            val logIn = async { repository.logIn(email, "secret123") }
            runCurrent()

            storage.clear()
            network.gate!!.complete(Unit)
            logIn.await()

            assertNull(storage.session)
        }

        @Test
        fun givenAnotherSessionSavedWhileLogInIsInFlight_whenTheResponseArrives_thenTheNewerSessionIsKept() = runTest {
            val network = AuthNetworkServiceMock().apply { gate = CompletableDeferred() }
            val repository = DefaultAuthRepository(network, storage)
            val newer = Session("tok_newer", "bob@example.com")
            val logIn = async { repository.logIn(email, "secret123") }
            runCurrent()

            storage.save(newer)
            network.gate!!.complete(Unit)
            logIn.await()

            assertEquals(newer, storage.session)
        }
    }

    class LogOut {
        private val storage = SessionStorageMock(expectedSession)

        @Test
        fun givenStoredSession_whenLoggingOut_thenCallsTheApiAndClears() = runTest {
            val network = AuthNetworkServiceMock()

            DefaultAuthRepository(network, storage).logOut()

            assertEquals(listOf<Call>(Call.LogOut), network.calls)
            assertNull(storage.session)
        }

        @Test
        fun givenStoredSession_whenLoggingOut_thenRemovesThePushRegistrationBeforeTheApiCallAndClears() = runTest {
            val order = mutableListOf<String>()
            val network = AuthNetworkServiceMock().apply { onLogOut = { order += "logOut" } }

            DefaultAuthRepository(network, storage, unregisterPush = { order += "unregister" }).logOut()

            assertEquals(listOf("unregister", "logOut"), order)
            assertNull(storage.session)
        }

        @Test
        fun givenThePushRemovalFails_whenLoggingOut_thenStillLogsOutAndClears() = runTest {
            val network = AuthNetworkServiceMock()

            DefaultAuthRepository(network, storage, unregisterPush = { throw AuthError.Transport }).logOut()

            assertEquals(listOf<Call>(Call.LogOut), network.calls)
            assertNull(storage.session)
        }

        @Test
        fun givenStoredSession_whenLoggingOut_thenDeletesTheFcmToken() = runTest {
            var deletions = 0

            DefaultAuthRepository(AuthNetworkServiceMock(), storage, deletePushToken = { deletions++ }).logOut()

            assertEquals(1, deletions)
            assertNull(storage.session)
        }

        @Test
        fun givenTheApiIsUnreachable_whenLoggingOut_thenStillDeletesTheFcmToken() = runTest {
            var deletions = 0
            val network = AuthNetworkServiceMock(logOutResult = Result.failure(AuthError.Transport))

            DefaultAuthRepository(network, storage, unregisterPush = { throw AuthError.Transport }, deletePushToken = { deletions++ }).logOut()

            assertEquals(1, deletions)
            assertNull(storage.session)
        }

        @Test
        fun givenTheTokenDeletionNeverCompletes_whenLoggingOut_thenStillLogsOutAndClears() = runTest {
            val network = AuthNetworkServiceMock()

            DefaultAuthRepository(network, storage, deletePushToken = { awaitCancellation() }).logOut()

            assertEquals(listOf<Call>(Call.LogOut), network.calls)
            assertNull(storage.session)
        }

        @Test
        fun givenTheTokenDeletionFails_whenLoggingOut_thenStillLogsOutAndClears() = runTest {
            val network = AuthNetworkServiceMock()

            DefaultAuthRepository(network, storage, deletePushToken = { throw IllegalStateException("fcm") }).logOut()

            assertEquals(listOf<Call>(Call.LogOut), network.calls)
            assertNull(storage.session)
        }

        @Test
        fun givenNoSession_whenLoggingOut_thenNoPushRemoval() = runTest {
            var removals = 0

            DefaultAuthRepository(AuthNetworkServiceMock(), SessionStorageMock(), unregisterPush = { removals++ }).logOut()

            assertEquals(0, removals)
        }

        @Test
        fun givenApiFailure_whenLoggingOut_thenStillClears() = runTest {
            val network = AuthNetworkServiceMock(logOutResult = Result.failure(AuthError.Transport))

            DefaultAuthRepository(network, storage).logOut()

            assertNull(storage.session)
        }

        @Test
        fun givenServerError_whenLoggingOut_thenStillClears() = runTest {
            val network = AuthNetworkServiceMock(logOutResult = Result.failure(AuthError.Unexpected))

            DefaultAuthRepository(network, storage).logOut()

            assertNull(storage.session)
        }

        @Test
        fun givenNoSession_whenLoggingOut_thenNoCallAndStillClears() = runTest {
            val storage = SessionStorageMock()
            val network = AuthNetworkServiceMock()

            DefaultAuthRepository(network, storage).logOut()

            assertTrue(network.calls.isEmpty())
            assertEquals(1, storage.clearCount)
        }

        @Test
        fun givenStorageReadError_whenLoggingOut_thenNoCallAndStillClears() = runTest {
            storage.loadError = IOException("unreadable")
            val network = AuthNetworkServiceMock()

            DefaultAuthRepository(network, storage).logOut()

            assertTrue(network.calls.isEmpty())
            assertEquals(1, storage.clearCount)
        }

        @Test
        fun givenLogOutCallInFlight_thenTheLocalSessionIsStillStored() = runTest {
            val network = AuthNetworkServiceMock().apply { gate = CompletableDeferred() }
            val logOut = async { DefaultAuthRepository(network, storage).logOut() }
            runCurrent()

            assertEquals(expectedSession, storage.session)

            network.gate!!.complete(Unit)
            logOut.await()
            assertNull(storage.session)
        }

        @Test
        fun givenLogOutInFlight_whenCancelled_thenStillClearsTheSession() = runTest {
            val network = AuthNetworkServiceMock().apply { gate = CompletableDeferred() }
            val logOut = launch { DefaultAuthRepository(network, storage).logOut() }
            runCurrent()

            logOut.cancelAndJoin()

            assertEquals(1, storage.clearCount)
            assertNull(storage.session)
        }
    }
}
