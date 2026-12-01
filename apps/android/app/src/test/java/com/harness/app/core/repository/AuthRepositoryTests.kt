@file:OptIn(ExperimentalCoroutinesApi::class)

package com.harness.app.core.repository

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.model.Session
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
