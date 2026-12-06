@file:OptIn(ExperimentalCoroutinesApi::class)

package com.harness.app.core.repository

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.ChangeStatus
import com.harness.app.core.model.Device
import com.harness.app.core.model.Email
import com.harness.app.core.model.FullName
import com.harness.app.core.model.Profile
import com.harness.app.core.model.Username
import com.harness.app.core.model.Password
import com.harness.app.core.model.Session
import com.harness.app.core.model.SessionState
import com.harness.app.core.model.SignOutReason
import com.harness.app.core.model.User
import com.harness.app.core.model.VerificationCode
import com.harness.app.mock.services.network.UserNetworkServiceMock.Call
import com.harness.app.mock.services.network.UserNetworkServiceMock
import com.harness.app.mock.services.storage.SessionStorageMock
import java.io.IOException
import java.time.Instant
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

private fun failingActions(error: AuthError) = UserNetworkServiceMock(
    actionResult = Result.failure(error),
    confirmResult = Result.failure(error),
)

private val newPassword = Password.new("new-secret1")!!
private val newEmail = Email.parse("new@example.com")!!
private val code = VerificationCode.parse("123456")!!

@RunWith(Enclosed::class)
class UserRepositoryTests {

    class ProfileCalls {
        private val storage = SessionStorageMock(storedSession)

        @Test
        fun givenAProfile_whenReadingIt_thenReturnsItFromTheNetworkService() = runTest {
            val expected = Profile("ada@example.com", "ada", "Ada Lovelace", null)
            val service = UserNetworkServiceMock(profileResult = Result.success(expected))

            assertEquals(expected, DefaultUserRepository(service, storage).profile())
            assertEquals(listOf<Call>(Call.Profile), service.calls)
        }

        @Test
        fun givenFields_whenUpdatingTheProfile_thenSendsThemAndReturnsTheSavedProfile() = runTest {
            val saved = Profile("ada@example.com", "ada", "Ada Lovelace", null)
            val service = UserNetworkServiceMock(updateProfileResult = Result.success(saved))

            val profile = DefaultUserRepository(service, storage).updateProfile(Username.parse("ada"), FullName.parse("Ada Lovelace"))

            assertEquals(saved, profile)
            assertEquals(listOf<Call>(Call.UpdateProfile("ada", "Ada Lovelace")), service.calls)
        }

        @Test
        fun givenUsernameTaken_whenUpdatingTheProfile_thenThrowsItAndKeepsTheSession() = runTest {
            val service = UserNetworkServiceMock(updateProfileResult = Result.failure(AuthError.UsernameTaken))

            val error = runCatching { DefaultUserRepository(service, storage).updateProfile(Username.parse("admin"), null) }.exceptionOrNull()

            assertEquals(AuthError.UsernameTaken, error)
            assertEquals(storedSession, storage.load())
        }

        @Test
        fun givenAnExpiredSession_whenReadingTheProfile_thenClearsTheSessionAndRecordsWhy() = runTest {
            val repository = DefaultUserRepository(UserNetworkServiceMock(profileResult = Result.failure(AuthError.SessionExpired)), storage)

            val error = runCatching { repository.profile() }.exceptionOrNull()

            assertEquals(AuthError.SessionExpired, error)
            assertNull(storage.load())
            assertEquals(SignOutReason.SessionExpired, repository.consumeSignOutReason())
        }

        @Test
        fun givenARejectedSession_whenUpdatingTheProfile_thenClearsTheSessionSilently() = runTest {
            val repository = DefaultUserRepository(UserNetworkServiceMock(updateProfileResult = Result.failure(AuthError.SignedOut)), storage)

            runCatching { repository.updateProfile(null, null) }

            assertNull(storage.load())
            assertNull(repository.consumeSignOutReason())
        }

        @Test
        fun givenATransportError_whenReadingTheProfile_thenKeepsTheSession() = runTest {
            val repository = DefaultUserRepository(UserNetworkServiceMock(profileResult = Result.failure(AuthError.Transport)), storage)

            runCatching { repository.profile() }

            assertEquals(storedSession, storage.load())
        }
    }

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

    class ChangePassword {
        private val storage = SessionStorageMock(storedSession)
        private val network = UserNetworkServiceMock()
        private val repository = DefaultUserRepository(network, storage)

        @Test
        fun givenSuccess_whenChangingThePassword_thenSendsItAndRecordsTheStatusOnce() = runTest {
            repository.changePassword("old-secret1", newPassword)

            assertEquals(listOf<Call>(Call.ChangePassword("old-secret1", "new-secret1")), network.calls)
            assertEquals(ChangeStatus.PasswordChanged, repository.consumeChangeStatus())
            assertNull(repository.consumeChangeStatus())
        }

        @Test
        fun givenIncorrectPassword_whenChangingThePassword_thenThrowsAndRecordsNoStatus() = runTest {
            val repository = DefaultUserRepository(failingActions(AuthError.IncorrectPassword), storage)

            val error = runCatching { repository.changePassword("wrong", newPassword) }.exceptionOrNull()

            assertEquals(AuthError.IncorrectPassword, error)
            assertNull(repository.consumeChangeStatus())
            assertEquals(storedSession, storage.session)
        }

        @Test
        fun givenTransportError_whenChangingThePassword_thenKeepsTheSession() = runTest {
            val repository = DefaultUserRepository(failingActions(AuthError.Transport), storage)

            val error = runCatching { repository.changePassword("old-secret1", newPassword) }.exceptionOrNull()

            assertEquals(AuthError.Transport, error)
            assertEquals(storedSession, storage.session)
        }
    }

    class DeleteUser {
        private val storage = SessionStorageMock(storedSession)

        @Test
        fun givenSuccess_whenDeletingTheUser_thenSendsThePasswordClearsTheSessionAndRecordsTheReason() = runTest {
            val network = UserNetworkServiceMock()
            val repository = DefaultUserRepository(network, storage)

            repository.deleteUser("old-secret1")

            assertEquals(listOf<Call>(Call.DeleteUser("old-secret1")), network.calls)
            assertNull(storage.session)
            assertEquals(SignOutReason.UserDeleted, repository.consumeSignOutReason())
            assertNull(repository.consumeSignOutReason())
        }

        @Test
        fun givenSuccess_whenTheSignedOutStateIsPublished_thenTheReasonIsAlreadyRecorded() = runTest {
            val repository = DefaultUserRepository(UserNetworkServiceMock(), storage)
            val reason = CompletableDeferred<SignOutReason?>()
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) {
                repository.sessionStates().filter { it == SessionState.SignedOut }.first()
                reason.complete(repository.consumeSignOutReason())
            }

            repository.deleteUser("old-secret1")

            assertEquals(SignOutReason.UserDeleted, reason.await())
        }

        @Test
        fun givenIncorrectPasswordOrTransportOrTooManyAttempts_whenDeletingTheUser_thenThrowsAndKeepsTheSession() = runTest {
            for (failure in listOf(AuthError.IncorrectPassword, AuthError.Transport, AuthError.TooManyAttempts)) {
                val repository = DefaultUserRepository(failingActions(failure), storage)

                val error = runCatching { repository.deleteUser("old-secret1") }.exceptionOrNull()

                assertEquals(failure, error)
                assertEquals("$failure", storedSession, storage.session)
                assertNull(repository.consumeSignOutReason())
            }
        }

        @Test
        fun givenSessionExpired_whenDeletingTheUser_thenEndsTheSessionAsExpired() = runTest {
            val repository = DefaultUserRepository(failingActions(AuthError.SessionExpired), storage)

            val error = runCatching { repository.deleteUser("old-secret1") }.exceptionOrNull()

            assertEquals(AuthError.SessionExpired, error)
            assertNull(storage.session)
            assertEquals(SignOutReason.SessionExpired, repository.consumeSignOutReason())
        }

        @Test
        fun givenSignedOut_whenDeletingTheUser_thenEndsTheSessionSilently() = runTest {
            val repository = DefaultUserRepository(failingActions(AuthError.SignedOut), storage)

            runCatching { repository.deleteUser("old-secret1") }

            assertNull(storage.session)
            assertNull(repository.consumeSignOutReason())
        }

        @Test
        fun givenASessionReplacedMeanwhile_whenTheDeletionAnswersLate_thenTheNewerSessionIsKept() = runTest {
            val network = UserNetworkServiceMock().apply { gate = CompletableDeferred() }
            val repository = DefaultUserRepository(network, storage)
            val newer = Session("tok_newer", "bob@example.com")
            val deletion = async { runCatching { repository.deleteUser("old-secret1") } }
            runCurrent()

            storage.clear()
            storage.save(newer)
            network.gate!!.complete(Unit)
            deletion.await()

            assertEquals(newer, storage.session)
            assertNull(repository.consumeSignOutReason())
        }
    }

    class PendingEmailChange {
        private val storage = SessionStorageMock(storedSession)
        private val network = UserNetworkServiceMock()
        private val repository = DefaultUserRepository(network, storage)

        @Test
        fun givenNewRepository_thenThereIsNoPendingChange() {
            assertNull(repository.pendingEmailChange)
        }

        @Test
        fun givenSuccess_whenRequestingAChange_thenSendsItAndKeepsTheNewEmailPending() = runTest {
            repository.requestEmailChange(newEmail, "old-secret1")

            assertEquals(listOf<Call>(Call.RequestEmailChange("new@example.com", "old-secret1")), network.calls)
            assertEquals("new@example.com", repository.pendingEmailChange)
        }

        @Test
        fun givenAPendingChange_whenRequestingAnother_thenItReplacesTheFirst() = runTest {
            repository.requestEmailChange(newEmail, "old-secret1")

            repository.requestEmailChange(Email.parse("other@example.com")!!, "old-secret1")

            assertEquals("other@example.com", repository.pendingEmailChange)
        }

        @Test
        fun givenAFailedRequest_whenRequestingAChange_thenNothingIsPending() = runTest {
            val repository = DefaultUserRepository(failingActions(AuthError.EmailTaken), storage)

            val error = runCatching { repository.requestEmailChange(newEmail, "old-secret1") }.exceptionOrNull()

            assertEquals(AuthError.EmailTaken, error)
            assertNull(repository.pendingEmailChange)
        }

        @Test
        fun givenAPendingChange_whenCancelling_thenItIsDroppedAndNothingIsSent() = runTest {
            repository.requestEmailChange(newEmail, "old-secret1")

            repository.cancelEmailChange()

            assertNull(repository.pendingEmailChange)
            assertEquals(1, network.calls.size)
        }

        @Test
        fun givenAPendingChange_whenResending_thenSendsAndKeepsIt() = runTest {
            repository.requestEmailChange(newEmail, "old-secret1")

            repository.resendEmailChange()

            assertEquals(Call.ResendEmailChange, network.calls.last())
            assertEquals("new@example.com", repository.pendingEmailChange)
        }
    }

    class ConfirmEmailChange {
        private val storage = SessionStorageMock(storedSession)
        private val network = UserNetworkServiceMock()
        private val repository = DefaultUserRepository(network, storage)

        @Test
        fun givenARightCode_whenConfirming_thenSavesTheSameTokenWithTheNewEmail() = runTest {
            repository.requestEmailChange(newEmail, "old-secret1")

            repository.confirmEmailChange(code)

            assertEquals(Call.ConfirmEmailChange("123456"), network.calls.last())
            assertEquals(Session("tok_abc123", "new@example.com"), storage.session)
        }

        @Test
        fun givenARightCode_whenConfirming_thenSessionStatesEmitTheNewEmail() = runTest {
            val states = repository.sessionStates()
            repository.requestEmailChange(newEmail, "old-secret1")

            repository.confirmEmailChange(code)

            assertEquals(SessionState.SignedIn(User("new@example.com")), states.value)
        }

        @Test
        fun givenARightCode_whenConfirming_thenClearsThePendingChangeAndRecordsTheStatusOnce() = runTest {
            repository.requestEmailChange(newEmail, "old-secret1")

            repository.confirmEmailChange(code)

            assertNull(repository.pendingEmailChange)
            assertEquals(ChangeStatus.EmailChanged, repository.consumeChangeStatus())
            assertNull(repository.consumeChangeStatus())
        }

        @Test
        fun givenAWrongCode_whenConfirming_thenKeepsEverythingAsIs() = runTest {
            val repository = DefaultUserRepository(UserNetworkServiceMock(confirmResult = Result.failure(AuthError.IncorrectCode)), storage)
            repository.requestEmailChange(newEmail, "old-secret1")

            val error = runCatching { repository.confirmEmailChange(code) }.exceptionOrNull()

            assertEquals(AuthError.IncorrectCode, error)
            assertEquals(storedSession, storage.session)
            assertEquals("new@example.com", repository.pendingEmailChange)
            assertNull(repository.consumeChangeStatus())
        }

        @Test
        fun givenASessionReplacedMeanwhile_whenAConfirmArrivesLate_thenTheNewerSessionIsKept() = runTest {
            val network = UserNetworkServiceMock().apply { gate = CompletableDeferred() }
            val repository = DefaultUserRepository(network, storage)
            val newer = Session("tok_newer", "bob@example.com")
            val confirm = async { runCatching { repository.confirmEmailChange(code) } }
            runCurrent()

            storage.clear()
            storage.save(newer)
            network.gate!!.complete(Unit)
            confirm.await()

            assertEquals(newer, storage.session)
            assertNull(repository.consumeChangeStatus())
        }
    }

    class EndedSession {
        private val storage = SessionStorageMock(storedSession)

        private suspend fun DefaultUserRepository.everyAction(): List<Throwable?> = listOf(
            runCatching { changePassword("old-secret1", newPassword) }.exceptionOrNull(),
            runCatching { requestEmailChange(newEmail, "old-secret1") }.exceptionOrNull(),
            runCatching { confirmEmailChange(code) }.exceptionOrNull(),
            runCatching { resendEmailChange() }.exceptionOrNull(),
            runCatching { deleteUser("old-secret1") }.exceptionOrNull(),
        )

        @Test
        fun givenSessionExpired_whenAnActionRuns_thenClearsTheSessionAndRecordsTheReason() = runTest {
            val repository = DefaultUserRepository(failingActions(AuthError.SessionExpired), storage)

            val error = runCatching { repository.changePassword("old-secret1", newPassword) }.exceptionOrNull()

            assertEquals(AuthError.SessionExpired, error)
            assertNull(storage.session)
            assertEquals(SignOutReason.SessionExpired, repository.consumeSignOutReason())
        }

        @Test
        fun givenSessionExpired_whenEachActionRuns_thenEachThrowsExpired() = runTest {
            val repository = DefaultUserRepository(failingActions(AuthError.SessionExpired), storage)

            assertEquals(List(5) { AuthError.SessionExpired }, repository.everyAction())
        }

        @Test
        fun givenSignedOut_whenAnActionRuns_thenClearsTheSessionWithoutAReason() = runTest {
            val repository = DefaultUserRepository(failingActions(AuthError.SignedOut), storage)

            val error = runCatching { repository.changePassword("old-secret1", newPassword) }.exceptionOrNull()

            assertEquals(AuthError.SignedOut, error)
            assertNull(storage.session)
            assertNull(repository.consumeSignOutReason())
        }

        @Test
        fun givenAPendingChange_whenTheSessionEnds_thenThePendingChangeIsDropped() = runTest {
            val repository = DefaultUserRepository(
                UserNetworkServiceMock(actionResult = Result.success(Unit), confirmResult = Result.failure(AuthError.SignedOut)),
                storage,
            )
            repository.requestEmailChange(newEmail, "old-secret1")

            runCatching { repository.confirmEmailChange(code) }

            assertNull(repository.pendingEmailChange)
        }
    }

    class Devices {
        private val storage = SessionStorageMock(storedSession)
        private val devices = listOf(Device("ses_current", "Harness-Android", Instant.EPOCH, Instant.EPOCH, true))

        @Test
        fun givenSuccess_whenListingDevices_thenReturnsThemAndKeepsTheSession() = runTest {
            val repository = DefaultUserRepository(UserNetworkServiceMock(devicesResult = Result.success(devices)), storage)

            assertEquals(devices, repository.devices())
            assertEquals(storedSession, storage.session)
        }

        @Test
        fun givenSuccess_whenLoggingOutDevices_thenSendsEachCallAndKeepsTheSession() = runTest {
            val network = UserNetworkServiceMock()
            val repository = DefaultUserRepository(network, storage)

            repository.logOutDevice("ses_other")
            repository.logOutOtherDevices()

            assertEquals(listOf<Call>(Call.LogOutDevice("ses_other"), Call.LogOutOtherDevices), network.calls)
            assertEquals(storedSession, storage.session)
        }

        @Test
        fun givenSessionExpired_whenAnyDeviceCall_thenEndsTheSessionAsExpired() = runTest {
            val calls = listOf<suspend (UserRepository) -> Unit>(
                { it.devices() },
                { it.logOutDevice("ses_other") },
                { it.logOutOtherDevices() },
            )
            for (call in calls) {
                val storage = SessionStorageMock(storedSession)
                val network = UserNetworkServiceMock(
                    actionResult = Result.failure(AuthError.SessionExpired),
                    devicesResult = Result.failure(AuthError.SessionExpired),
                )
                val repository = DefaultUserRepository(network, storage)

                val error = runCatching { call(repository) }.exceptionOrNull()

                assertEquals(AuthError.SessionExpired, error)
                assertNull(storage.session)
                assertEquals(SignOutReason.SessionExpired, repository.consumeSignOutReason())
            }
        }

        @Test
        fun givenSignedOut_whenAnyDeviceCall_thenEndsTheSessionSilently() = runTest {
            val network = UserNetworkServiceMock(
                actionResult = Result.failure(AuthError.SignedOut),
                devicesResult = Result.failure(AuthError.SignedOut),
            )
            val repository = DefaultUserRepository(network, storage)

            val error = runCatching { repository.devices() }.exceptionOrNull()

            assertEquals(AuthError.SignedOut, error)
            assertNull(storage.session)
            assertNull(repository.consumeSignOutReason())
        }

        @Test
        fun givenOtherErrors_whenAnyDeviceCall_thenSurfaceThemAndKeepTheSession() = runTest {
            for (failure in listOf(AuthError.Transport, AuthError.Unexpected, AuthError.TooManyAttempts)) {
                val network = UserNetworkServiceMock(
                    actionResult = Result.failure(failure),
                    devicesResult = Result.failure(failure),
                )
                val repository = DefaultUserRepository(network, storage)

                assertEquals(failure, runCatching { repository.devices() }.exceptionOrNull())
                assertEquals(failure, runCatching { repository.logOutDevice("ses_other") }.exceptionOrNull())
                assertEquals(failure, runCatching { repository.logOutOtherDevices() }.exceptionOrNull())
                assertEquals(storedSession, storage.session)
            }
        }
    }
}
