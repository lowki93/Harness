@file:OptIn(ExperimentalCoroutinesApi::class)

package com.harness.app.core.repository

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Session
import com.harness.app.core.model.SessionState
import com.harness.app.core.model.SignOutReason
import com.harness.app.core.model.User
import com.harness.app.mock.services.network.UserNetworkServiceMock
import com.harness.app.mock.services.storage.SessionStorageMock
import java.io.IOException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private val storedSession = Session("tok_abc123", "ada@example.com")

private fun failing(error: AuthError) = UserNetworkServiceMock(Result.failure(error))

@RunWith(Enclosed::class)
class UserRepositoryTests {

    class Refresh {
        private val storage = SessionStorageMock(storedSession)

        @Test
        fun givenValidSession_whenRefreshing_thenReturnsTheUserAndKeepsTheSession() = runTest {
            val user = DefaultUserRepository(UserNetworkServiceMock(), storage).refreshCurrentUser()

            assertEquals(User("ada@example.com"), user)
            assertEquals(storedSession, storage.session)
        }

        @Test
        fun givenSessionExpired_whenRefreshing_thenThrowsExpiredAndClears() = runTest {
            val error = runCatching { DefaultUserRepository(failing(AuthError.SessionExpired), storage).refreshCurrentUser() }
                .exceptionOrNull()

            assertEquals(AuthError.SessionExpired, error)
            assertNull(storage.session)
        }

        @Test
        fun givenOtherUnauthorized_whenRefreshing_thenThrowsSignedOutAndClears() = runTest {
            val error = runCatching { DefaultUserRepository(failing(AuthError.SignedOut), storage).refreshCurrentUser() }
                .exceptionOrNull()

            assertEquals(AuthError.SignedOut, error)
            assertNull(storage.session)
        }

        @Test
        fun givenTransportError_whenRefreshing_thenThrowsTransportAndKeepsTheSession() = runTest {
            val error = runCatching { DefaultUserRepository(failing(AuthError.Transport), storage).refreshCurrentUser() }
                .exceptionOrNull()

            assertEquals(AuthError.Transport, error)
            assertEquals(storedSession, storage.session)
        }

        @Test
        fun givenStorageReadError_whenRefreshing_thenThrowsTransportWithoutCallAndKeepsTheSession() = runTest {
            storage.loadError = IOException("unreadable")
            val network = UserNetworkServiceMock()

            val error = runCatching { DefaultUserRepository(network, storage).refreshCurrentUser() }.exceptionOrNull()

            assertEquals(AuthError.Transport, error)
            assertEquals(0, network.callCount)
            assertEquals(storedSession, storage.session)
        }

        @Test
        fun givenNoSession_whenRefreshing_thenThrowsSignedOutWithoutCall() = runTest {
            val network = UserNetworkServiceMock()

            val error = runCatching { DefaultUserRepository(network, SessionStorageMock()).refreshCurrentUser() }
                .exceptionOrNull()

            assertEquals(AuthError.SignedOut, error)
            assertEquals(0, network.callCount)
        }

        @Test
        fun givenLogOutAndLogInDuringRefresh_whenALateExpiredArrives_thenTheNewerSessionIsKept() = runTest {
            val network = failing(AuthError.SessionExpired).apply { gate = CompletableDeferred() }
            val repository = DefaultUserRepository(network, storage)
            val newer = Session("tok_newer", "bob@example.com")
            val refresh = async { runCatching { repository.refreshCurrentUser() } }
            runCurrent()

            storage.clear()
            storage.save(newer)
            network.gate!!.complete(Unit)
            refresh.await()

            assertEquals(newer, storage.session)
            assertNull(repository.consumeSignOutReason())
        }
    }

    class SignOutReasons {
        private val storage = SessionStorageMock(storedSession)

        @Test
        fun givenSessionExpired_whenConsuming_thenReturnsExpiredOnceThenNull() = runTest {
            val repository = DefaultUserRepository(failing(AuthError.SessionExpired), storage)
            runCatching { repository.refreshCurrentUser() }

            assertEquals(SignOutReason.SessionExpired, repository.consumeSignOutReason())
            assertNull(repository.consumeSignOutReason())
        }

        @Test
        fun givenSilentSignOut_whenConsuming_thenNull() = runTest {
            val repository = DefaultUserRepository(failing(AuthError.SignedOut), storage)
            runCatching { repository.refreshCurrentUser() }

            assertNull(repository.consumeSignOutReason())
        }

        @Test
        fun givenTransportError_whenConsuming_thenNull() = runTest {
            val repository = DefaultUserRepository(failing(AuthError.Transport), storage)
            runCatching { repository.refreshCurrentUser() }

            assertNull(repository.consumeSignOutReason())
        }

        @Test
        fun givenNothingRefreshed_whenConsuming_thenNull() = runTest {
            assertNull(DefaultUserRepository(UserNetworkServiceMock(), storage).consumeSignOutReason())
        }

        @Test
        fun givenSessionExpired_whenTheSignedOutStateIsPublished_thenTheReasonIsAlreadyRecorded() = runTest {
            val repository = DefaultUserRepository(failing(AuthError.SessionExpired), storage)
            val reason = CompletableDeferred<SignOutReason?>()
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) {
                repository.sessionStates().filter { it == SessionState.SignedOut }.first()
                reason.complete(repository.consumeSignOutReason())
            }

            runCatching { repository.refreshCurrentUser() }

            assertEquals(SignOutReason.SessionExpired, reason.await())
        }
    }

    class States {
        @Test
        fun givenStoredSession_whenReadingStates_thenSignedInWithTheStoredUser() = runTest {
            val repository = DefaultUserRepository(UserNetworkServiceMock(), SessionStorageMock(storedSession))

            assertEquals(SessionState.SignedIn(User("ada@example.com")), repository.sessionStates().value)
        }
    }

    class LaunchCheck {
        private val repository = DefaultUserRepository(UserNetworkServiceMock(), SessionStorageMock(storedSession))

        @Test
        fun givenFreshProcess_whenClaimingTheLaunchCheck_thenTrue() = runTest {
            assertTrue(repository.claimLaunchCheck())
        }

        @Test
        fun givenLaunchCheckClaimed_whenClaimingAgain_thenFalse() = runTest {
            repository.claimLaunchCheck()

            assertFalse(repository.claimLaunchCheck())
        }
    }
}
