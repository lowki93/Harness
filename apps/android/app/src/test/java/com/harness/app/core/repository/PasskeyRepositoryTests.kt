@file:OptIn(ExperimentalCoroutinesApi::class)

package com.harness.app.core.repository

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Email
import com.harness.app.core.model.Session
import com.harness.app.core.model.SignOutReason
import com.harness.app.core.model.TwoFactorStatus
import com.harness.app.core.services.network.passkey.PasskeyNetworkService
import com.harness.app.mock.services.network.AvatarUploadServiceMock
import com.harness.app.mock.services.network.EventNetworkServiceMock
import com.harness.app.mock.services.network.PasskeyNetworkServiceMock
import com.harness.app.mock.services.network.PasskeyNetworkServiceMock.Call
import com.harness.app.mock.services.network.UserNetworkServiceMock
import com.harness.app.mock.services.storage.SessionStorageMock
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private val storedSession = Session("tok_abc123", "ada@example.com")

private fun makePasskeyRepository(service: PasskeyNetworkService, storage: SessionStorageMock): Pair<DefaultPasskeyRepository, UserRepository> {
    val users = DefaultUserRepository(UserNetworkServiceMock(), EventNetworkServiceMock(), storage, AvatarUploadServiceMock())
    return DefaultPasskeyRepository(service, storage, users) to users
}

@RunWith(Enclosed::class)
class PasskeyRepositoryTests {

    class TwoFactor {
        private val storage = SessionStorageMock(storedSession)

        @Test
        fun givenPasskeys_whenReadingTheStatus_thenReturnsItAndKeepsTheSession() = runTest {
            val network = PasskeyNetworkServiceMock(Result.success(TwoFactorStatus(passkeyCount = 2)))
            val (repository, _) = makePasskeyRepository(network, storage)

            assertEquals(TwoFactorStatus(passkeyCount = 2), repository.twoFactorStatus())
            assertEquals(listOf<Call>(Call.TwoFactorStatus), network.calls)
            assertEquals(storedSession, storage.session)
        }

        @Test
        fun givenSessionExpired_whenReadingTheStatus_thenEndsTheSessionAsExpired() = runTest {
            val (repository, users) = makePasskeyRepository(PasskeyNetworkServiceMock(Result.failure(AuthError.SessionExpired)), storage)

            val error = runCatching { repository.twoFactorStatus() }.exceptionOrNull()

            assertEquals(AuthError.SessionExpired, error)
            assertNull(storage.session)
            assertEquals(SignOutReason.SessionExpired, users.consumeSignOutReason())
        }

        @Test
        fun givenSignedOut_whenReadingTheStatus_thenEndsTheSessionSilently() = runTest {
            val (repository, users) = makePasskeyRepository(PasskeyNetworkServiceMock(Result.failure(AuthError.SignedOut)), storage)

            val error = runCatching { repository.twoFactorStatus() }.exceptionOrNull()

            assertEquals(AuthError.SignedOut, error)
            assertNull(storage.session)
            assertNull(users.consumeSignOutReason())
        }

        @Test
        fun givenTransportOrUnexpectedFailure_whenReadingTheStatus_thenSurfacesItAndKeepsTheSession() = runTest {
            for (failure in listOf(AuthError.Transport, AuthError.Unexpected)) {
                val (repository, _) = makePasskeyRepository(PasskeyNetworkServiceMock(Result.failure(failure)), storage)

                assertEquals(failure, runCatching { repository.twoFactorStatus() }.exceptionOrNull())
                assertEquals(storedSession, storage.session)
            }
        }

        @Test
        fun givenANewSessionMeanwhile_whenALateSessionExpiredArrives_thenTheNewSessionIsKept() = runTest(UnconfinedTestDispatcher()) {
            val network = PasskeyNetworkServiceMock(Result.failure(AuthError.SessionExpired)).apply { gate = CompletableDeferred() }
            val (repository, users) = makePasskeyRepository(network, storage)
            val call = async { runCatching { repository.twoFactorStatus() }.exceptionOrNull() }
            val other = Session("tok_new", "grace@example.com")
            storage.clear()
            storage.save(other)

            network.gate?.complete(Unit)

            assertEquals(AuthError.SessionExpired, call.await())
            assertEquals(other, storage.session)
            assertNull(users.consumeSignOutReason())
        }

        @Test
        fun givenAPendingEmailChange_whenARequestIsRejected_thenThePendingChangeIsDropped() = runTest {
            val (repository, users) = makePasskeyRepository(PasskeyNetworkServiceMock(Result.failure(AuthError.SessionExpired)), storage)
            users.requestEmailChange(Email.parse("new@example.com")!!, "old-secret1")

            runCatching { repository.twoFactorStatus() }

            assertNull(users.pendingEmailChange)
        }

        @Test
        fun givenNoStoredSession_whenARequestIsRejected_thenNothingIsEnded() = runTest {
            val storage = SessionStorageMock()
            val (repository, _) = makePasskeyRepository(PasskeyNetworkServiceMock(Result.failure(AuthError.SignedOut)), storage)
            val before = storage.generation()

            val error = runCatching { repository.twoFactorStatus() }.exceptionOrNull()

            assertEquals(AuthError.SignedOut, error)
            assertEquals(before, storage.generation())
        }
    }
}
