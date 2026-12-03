@file:OptIn(ExperimentalCoroutinesApi::class)

package com.harness.app.core.repository

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.AuthOutcome
import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.model.PendingVerification
import com.harness.app.core.model.Session
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.services.network.auth.AuthNetworkResult
import com.harness.app.mock.services.network.AuthNetworkServiceMock
import com.harness.app.mock.services.network.AuthNetworkServiceMock.Call
import com.harness.app.mock.services.storage.SessionStorageMock
import java.io.IOException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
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

@RunWith(Enclosed::class)
class AuthRepositoryTests {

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
