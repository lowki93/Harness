@file:OptIn(ExperimentalCoroutinesApi::class)

package com.harness.app.core.repository

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Device
import com.harness.app.core.model.Email
import com.harness.app.core.model.Session
import com.harness.app.core.model.SignOutReason
import com.harness.app.core.services.network.session.SessionNetworkService
import com.harness.app.mock.services.network.AvatarUploadServiceMock
import com.harness.app.mock.services.network.EventNetworkServiceMock
import com.harness.app.mock.services.network.SessionNetworkServiceMock
import com.harness.app.mock.services.network.SessionNetworkServiceMock.Call
import com.harness.app.mock.services.network.UserNetworkServiceMock
import com.harness.app.mock.services.storage.SessionStorageMock
import java.time.Instant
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

private fun makeSessionRepository(service: SessionNetworkService, storage: SessionStorageMock): Pair<DefaultSessionRepository, UserRepository> {
    val users = DefaultUserRepository(UserNetworkServiceMock(), EventNetworkServiceMock(), storage, AvatarUploadServiceMock())
    return DefaultSessionRepository(service, storage, users) to users
}

@RunWith(Enclosed::class)
class SessionRepositoryTests {

    class Devices {
        private val storage = SessionStorageMock(storedSession)
        private val devices = listOf(Device("ses_current", "Harness-Android", Instant.EPOCH, Instant.EPOCH, true))

        @Test
        fun givenSuccess_whenListingDevices_thenReturnsThemAndKeepsTheSession() = runTest {
            val (repository, _) = makeSessionRepository(SessionNetworkServiceMock(devicesResult = Result.success(devices)), storage)

            assertEquals(devices, repository.devices())
            assertEquals(storedSession, storage.session)
        }

        @Test
        fun givenSuccess_whenLoggingOutDevices_thenSendsEachCallAndKeepsTheSession() = runTest {
            val network = SessionNetworkServiceMock()
            val (repository, _) = makeSessionRepository(network, storage)

            repository.logOutDevice("ses_other")
            repository.logOutOtherDevices()

            assertEquals(listOf<Call>(Call.LogOutDevice("ses_other"), Call.LogOutOtherDevices), network.calls)
            assertEquals(storedSession, storage.session)
        }

        @Test
        fun givenSessionExpired_whenAnyDeviceCall_thenEndsTheSessionAsExpired() = runTest {
            val calls = listOf<suspend (SessionRepository) -> Unit>(
                { it.devices() },
                { it.logOutDevice("ses_other") },
                { it.logOutOtherDevices() },
            )
            for (call in calls) {
                val storage = SessionStorageMock(storedSession)
                val network = SessionNetworkServiceMock(
                    devicesResult = Result.failure(AuthError.SessionExpired),
                    actionResult = Result.failure(AuthError.SessionExpired),
                )
                val (repository, users) = makeSessionRepository(network, storage)

                val error = runCatching { call(repository) }.exceptionOrNull()

                assertEquals(AuthError.SessionExpired, error)
                assertNull(storage.session)
                assertEquals(SignOutReason.SessionExpired, users.consumeSignOutReason())
            }
        }

        @Test
        fun givenSignedOut_whenAnyDeviceCall_thenEndsTheSessionSilently() = runTest {
            val network = SessionNetworkServiceMock(
                devicesResult = Result.failure(AuthError.SignedOut),
                actionResult = Result.failure(AuthError.SignedOut),
            )
            val (repository, users) = makeSessionRepository(network, storage)

            val error = runCatching { repository.devices() }.exceptionOrNull()

            assertEquals(AuthError.SignedOut, error)
            assertNull(storage.session)
            assertNull(users.consumeSignOutReason())
        }

        @Test
        fun givenOtherErrors_whenAnyDeviceCall_thenSurfaceThemAndKeepTheSession() = runTest {
            for (failure in listOf(AuthError.Transport, AuthError.Unexpected, AuthError.TooManyAttempts)) {
                val network = SessionNetworkServiceMock(
                    devicesResult = Result.failure(failure),
                    actionResult = Result.failure(failure),
                )
                val (repository, _) = makeSessionRepository(network, storage)

                assertEquals(failure, runCatching { repository.devices() }.exceptionOrNull())
                assertEquals(failure, runCatching { repository.logOutDevice("ses_other") }.exceptionOrNull())
                assertEquals(failure, runCatching { repository.logOutOtherDevices() }.exceptionOrNull())
                assertEquals(storedSession, storage.session)
            }
        }

        @Test
        fun givenANewSessionMeanwhile_whenALateSessionExpiredArrives_thenTheNewSessionIsKept() = runTest(UnconfinedTestDispatcher()) {
            val network = SessionNetworkServiceMock(devicesResult = Result.failure(AuthError.SessionExpired)).apply { gate = CompletableDeferred() }
            val (repository, users) = makeSessionRepository(network, storage)
            val call = async { runCatching { repository.devices() }.exceptionOrNull() }
            val other = Session("tok_new", "grace@example.com")
            storage.clear()
            storage.save(other)

            network.gate?.complete(Unit)

            assertEquals(AuthError.SessionExpired, call.await())
            assertEquals(other, storage.session)
            assertNull(users.consumeSignOutReason())
        }

        @Test
        fun givenNoStoredSession_whenARequestIsRejected_thenNothingIsEnded() = runTest {
            val storage = SessionStorageMock()
            val network = SessionNetworkServiceMock(devicesResult = Result.failure(AuthError.SignedOut))
            val (repository, _) = makeSessionRepository(network, storage)
            val before = storage.generation()

            val error = runCatching { repository.devices() }.exceptionOrNull()

            assertEquals(AuthError.SignedOut, error)
            assertEquals(before, storage.generation())
        }

        @Test
        fun givenAPendingEmailChange_whenARequestIsRejected_thenThePendingChangeIsDropped() = runTest {
            val network = SessionNetworkServiceMock(devicesResult = Result.failure(AuthError.SessionExpired))
            val (repository, users) = makeSessionRepository(network, storage)
            users.requestEmailChange(Email.parse("new@example.com")!!, "old-secret1")

            runCatching { repository.devices() }

            assertNull(users.pendingEmailChange)
        }
    }
}
