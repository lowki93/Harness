@file:OptIn(ExperimentalCoroutinesApi::class)

package com.harness.app.core.repository

import com.harness.app.app.main.AppLink
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.ChangeStatus
import com.harness.app.core.model.Device
import com.harness.app.core.model.Email
import com.harness.app.core.model.FullName
import com.harness.app.core.model.Profile
import com.harness.app.core.model.ProfileStreamEvent
import com.harness.app.core.model.Username
import com.harness.app.core.model.Password
import com.harness.app.core.model.Session
import com.harness.app.core.model.SessionState
import com.harness.app.core.model.SignOutReason
import com.harness.app.core.model.TwoFactorStatus
import com.harness.app.core.model.User
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.services.network.avatar.AvatarUploadService
import com.harness.app.core.services.network.user.AvatarUploadTicket
import com.harness.app.core.services.network.user.UserNetworkService
import com.harness.app.core.services.storage.SessionStorage
import com.harness.app.mock.services.network.AvatarUploadServiceMock
import com.harness.app.mock.services.network.UserNetworkServiceMock.Call
import com.harness.app.mock.services.network.UserNetworkServiceMock
import com.harness.app.mock.services.storage.SessionStorageMock
import java.io.IOException
import java.time.Instant
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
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

private val storedSession = Session("tok_abc123", "ada@example.com")

private fun failing(error: AuthError) = UserNetworkServiceMock(Result.failure(error))

private fun failingActions(error: AuthError) = UserNetworkServiceMock(
    actionResult = Result.failure(error),
    confirmResult = Result.failure(error),
)

private fun makeRepository(
    service: UserNetworkService,
    storage: SessionStorage,
    uploader: AvatarUploadService = AvatarUploadServiceMock(),
) = DefaultUserRepository(service, storage, uploader)

private val newPassword = Password.new("new-secret1")!!
private val newEmail = Email.parse("new@example.com")!!
private val code = VerificationCode.parse("123456")!!

@RunWith(Enclosed::class)
class UserRepositoryTests {

    /** The profile the Signed-in card and the Profile form observe: every answer and stream event writes to it (D22). */
    class ProfileStore {
        private val storage = SessionStorageMock(storedSession)
        private val ada = Profile("ada@example.com", "ada", "Ada Lovelace", "https://media.example.com/a.jpg")

        @Test
        fun givenNothingRead_whenObserving_thenTheStoreIsEmpty() {
            assertNull(makeRepository(UserNetworkServiceMock(), storage).profileStates().value)
        }

        @Test
        fun givenAProfile_whenReadingIt_thenTheStoreHoldsIt() = runTest {
            val service = UserNetworkServiceMock(profileResult = Result.success(ada))

            makeRepository(service, storage).profile()

            assertEquals(ada, storage.profileStates().value)
        }

        @Test
        fun givenAFailingRead_whenReadingIt_thenTheStoreIsUntouched() = runTest {
            val service = UserNetworkServiceMock(profileResult = Result.failure(AuthError.Transport))

            runCatching { makeRepository(service, storage).profile() }

            assertNull(storage.profileStates().value)
        }

        @Test
        fun givenASave_whenUpdatingTheProfile_thenTheStoreHoldsTheSavedProfile() = runTest {
            val service = UserNetworkServiceMock(updateProfileResult = Result.success(ada))

            makeRepository(service, storage).updateProfile(Username.parse("ada"), FullName.parse("Ada Lovelace"))

            assertEquals(ada, storage.profileStates().value)
        }

        @Test
        fun givenAPhoto_whenUploadingIt_thenTheStoreHoldsTheProfileWithTheNewAvatar() = runTest {
            val service = UserNetworkServiceMock(confirmAvatarResult = Result.success(ada))

            makeRepository(service, storage).uploadAvatar(byteArrayOf(1, 2, 3))

            assertEquals(ada, storage.profileStates().value)
        }

        @Test
        fun givenAStoredProfile_whenRemovingTheAvatar_thenTheStoreDropsTheAvatarWithoutAnEvent() = runTest {
            storage.saveProfile(ada, storage.generation())

            makeRepository(UserNetworkServiceMock(), storage).removeAvatar()

            assertEquals(ada.copy(avatarUrl = null), storage.profileStates().value)
        }

        @Test
        fun givenAFailedRemoval_whenRemovingTheAvatar_thenTheStoreKeepsIt() = runTest {
            storage.saveProfile(ada, storage.generation())
            val service = UserNetworkServiceMock(removeAvatarResult = Result.failure(AuthError.Transport))

            runCatching { makeRepository(service, storage).removeAvatar() }

            assertEquals(ada, storage.profileStates().value)
        }

        @Test
        fun givenNoStoredProfile_whenRemovingTheAvatar_thenTheStoreStaysEmpty() = runTest {
            makeRepository(UserNetworkServiceMock(), storage).removeAvatar()

            assertNull(storage.profileStates().value)
        }
    }

    class LiveStream {
        private val storage = SessionStorageMock(storedSession)
        private val ada = Profile("ada@example.com", "ada", "Ada Lovelace", null)
        private val countess = ada.copy(username = "countess")

        @Test
        fun givenEvents_whenFollowing_thenEachOneIsWrittenToTheStoreAndItReturnsWhenTheStreamEnds() = runTest(UnconfinedTestDispatcher()) {
            val service = UserNetworkServiceMock().apply { eventsFlow = flowOf(ProfileStreamEvent.Profile(ada), ProfileStreamEvent.Profile(countess)) }
            val repository = makeRepository(service, storage)
            val seen = mutableListOf<Profile?>()
            val collector = launch { storage.profileStates().collect { seen += it } }

            repository.followProfileEvents {}
            collector.cancel()

            assertEquals(listOf(null, ada, countess), seen)
            assertEquals(listOf<Call>(Call.ProfileEvents), service.calls)
        }

        @Test
        fun givenANotificationsSignal_whenFollowing_thenCallsBackOncePerSignalAndStillSavesProfiles() = runTest(UnconfinedTestDispatcher()) {
            val service = UserNetworkServiceMock().apply {
                eventsFlow = flowOf(
                    ProfileStreamEvent.Profile(ada),
                    ProfileStreamEvent.NotificationsChanged,
                    ProfileStreamEvent.NotificationsChanged,
                    ProfileStreamEvent.Profile(countess),
                )
            }
            val repository = makeRepository(service, storage)
            var signals = 0

            repository.followProfileEvents { signals++ }

            assertEquals(2, signals)
            assertEquals(countess, storage.profileStates().value)
        }

        @Test
        fun givenAnOpenStreamWithItsFirstEvent_whenRefreshingUnlessLive_thenNoRequestIsMade() = runTest(UnconfinedTestDispatcher()) {
            val open = CompletableDeferred<Unit>()
            val service = UserNetworkServiceMock().apply {
                eventsFlow = flow {
                    emit(ProfileStreamEvent.Profile(ada))
                    open.await()
                }
            }
            val repository = makeRepository(service, storage)
            val following = launch { repository.followProfileEvents {} }

            repository.refreshProfileUnlessLive()

            assertEquals(listOf<Call>(Call.ProfileEvents), service.calls)
            open.complete(Unit)
            following.join()
        }

        @Test
        fun givenNoStream_whenRefreshingUnlessLive_thenFetchesTheProfileIntoTheStore() = runTest {
            val service = UserNetworkServiceMock(profileResult = Result.success(ada))

            makeRepository(service, storage).refreshProfileUnlessLive()

            assertEquals(listOf<Call>(Call.Profile), service.calls)
            assertEquals(ada, storage.profileStates().value)
        }

        @Test
        fun givenAStreamThatEnded_whenRefreshingUnlessLive_thenFetchesTheProfile() = runTest {
            val service = UserNetworkServiceMock(profileResult = Result.success(countess)).apply { eventsFlow = flowOf(ProfileStreamEvent.Profile(ada)) }
            val repository = makeRepository(service, storage)
            repository.followProfileEvents {}

            repository.refreshProfileUnlessLive()

            assertEquals(listOf<Call>(Call.ProfileEvents, Call.Profile), service.calls)
            assertEquals(countess, storage.profileStates().value)
        }

        @Test
        fun givenAStreamThatOpenedWithoutAnEventYet_whenRefreshingUnlessLive_thenFetchesTheProfile() = runTest(UnconfinedTestDispatcher()) {
            val open = CompletableDeferred<Unit>()
            val service = UserNetworkServiceMock(profileResult = Result.success(ada)).apply { eventsFlow = flow { open.await() } }
            val repository = makeRepository(service, storage)
            val following = launch { repository.followProfileEvents {} }

            repository.refreshProfileUnlessLive()

            assertEquals(listOf<Call>(Call.ProfileEvents, Call.Profile), service.calls)
            open.complete(Unit)
            following.join()
        }

        @Test
        fun givenAStreamThatFailedAfterAnEvent_whenRefreshingUnlessLive_thenFetchesTheProfile() = runTest {
            val service = UserNetworkServiceMock(profileResult = Result.success(countess)).apply {
                eventsFlow = flow {
                    emit(ProfileStreamEvent.Profile(ada))
                    throw AuthError.Transport
                }
            }
            val repository = makeRepository(service, storage)
            runCatching { repository.followProfileEvents {} }

            repository.refreshProfileUnlessLive()

            assertEquals(listOf<Call>(Call.ProfileEvents, Call.Profile), service.calls)
        }

        @Test
        fun givenAFollowingStreamThatIsCancelled_whenRefreshingUnlessLive_thenFetchesTheProfile() = runTest(UnconfinedTestDispatcher()) {
            val service = UserNetworkServiceMock(profileResult = Result.success(ada)).apply {
                eventsFlow = flow {
                    emit(ProfileStreamEvent.Profile(countess))
                    CompletableDeferred<Unit>().await()
                }
            }
            val repository = makeRepository(service, storage)
            val following = launch { repository.followProfileEvents {} }
            following.cancel()

            repository.refreshProfileUnlessLive()

            assertEquals(listOf<Call>(Call.ProfileEvents, Call.Profile), service.calls)
        }

        @Test
        fun givenARejectedSession_whenFollowing_thenTheSessionIsClearedLikeOtherCalls() = runTest {
            val service = UserNetworkServiceMock().apply { eventsFlow = flow { throw AuthError.SessionExpired } }
            val repository = makeRepository(service, storage)

            val error = runCatching { repository.followProfileEvents {} }.exceptionOrNull()

            assertEquals(AuthError.SessionExpired, error)
            assertNull(storage.session)
            assertEquals(SignOutReason.SessionExpired, repository.consumeSignOutReason())
        }

        @Test
        fun givenAnUnauthenticatedStream_whenFollowing_thenTheSessionIsClearedSilently() = runTest {
            val service = UserNetworkServiceMock().apply { eventsFlow = flow { throw AuthError.SignedOut } }
            val repository = makeRepository(service, storage)

            val error = runCatching { repository.followProfileEvents {} }.exceptionOrNull()

            assertEquals(AuthError.SignedOut, error)
            assertNull(storage.session)
            assertNull(repository.consumeSignOutReason())
        }

        @Test
        fun givenATransportFailure_whenFollowing_thenItIsThrownAndTheSessionAndProfileStay() = runTest {
            storage.saveProfile(ada, storage.generation())
            val service = UserNetworkServiceMock().apply { eventsFlow = flow { throw AuthError.Transport } }

            val error = runCatching { makeRepository(service, storage).followProfileEvents {} }.exceptionOrNull()

            assertEquals(AuthError.Transport, error)
            assertEquals(storedSession, storage.session)
            assertEquals(ada, storage.profileStates().value)
        }

        @Test
        fun givenAnotherUserSignedInMeanwhile_whenALateEventArrives_thenTheStoreStaysEmpty() = runTest {
            val service = UserNetworkServiceMock().apply {
                eventsFlow = flow {
                    storage.clear()
                    storage.save(Session(token = "other", email = "grace@example.com"))
                    emit(ProfileStreamEvent.Profile(ada))
                }
            }

            makeRepository(service, storage).followProfileEvents {}

            assertNull(storage.profileStates().value)
        }

        @Test
        fun givenTheSessionIsCleared_whenFollowing_thenTheStoreIsEmpty() = runTest {
            val service = UserNetworkServiceMock().apply {
                eventsFlow = flow {
                    emit(ProfileStreamEvent.Profile(ada))
                    throw AuthError.SignedOut
                }
            }

            runCatching { makeRepository(service, storage).followProfileEvents {} }

            assertNull(storage.profileStates().value)
        }
    }

    class ProfileCalls {
        private val storage = SessionStorageMock(storedSession)

        @Test
        fun givenAProfile_whenReadingIt_thenReturnsItFromTheNetworkService() = runTest {
            val expected = Profile("ada@example.com", "ada", "Ada Lovelace", null)
            val service = UserNetworkServiceMock(profileResult = Result.success(expected))

            assertEquals(expected, makeRepository(service, storage).profile())
            assertEquals(listOf<Call>(Call.Profile), service.calls)
        }

        @Test
        fun givenFields_whenUpdatingTheProfile_thenSendsThemAndReturnsTheSavedProfile() = runTest {
            val saved = Profile("ada@example.com", "ada", "Ada Lovelace", null)
            val service = UserNetworkServiceMock(updateProfileResult = Result.success(saved))

            val profile = makeRepository(service, storage).updateProfile(Username.parse("ada"), FullName.parse("Ada Lovelace"))

            assertEquals(saved, profile)
            assertEquals(listOf<Call>(Call.UpdateProfile("ada", "Ada Lovelace")), service.calls)
        }

        @Test
        fun givenUsernameTaken_whenUpdatingTheProfile_thenThrowsItAndKeepsTheSession() = runTest {
            val service = UserNetworkServiceMock(updateProfileResult = Result.failure(AuthError.UsernameTaken))

            val error = runCatching { makeRepository(service, storage).updateProfile(Username.parse("admin"), null) }.exceptionOrNull()

            assertEquals(AuthError.UsernameTaken, error)
            assertEquals(storedSession, storage.load())
        }

        @Test
        fun givenAnExpiredSession_whenReadingTheProfile_thenClearsTheSessionAndRecordsWhy() = runTest {
            val repository = makeRepository(UserNetworkServiceMock(profileResult = Result.failure(AuthError.SessionExpired)), storage)

            val error = runCatching { repository.profile() }.exceptionOrNull()

            assertEquals(AuthError.SessionExpired, error)
            assertNull(storage.load())
            assertEquals(SignOutReason.SessionExpired, repository.consumeSignOutReason())
        }

        @Test
        fun givenARejectedSession_whenUpdatingTheProfile_thenClearsTheSessionSilently() = runTest {
            val repository = makeRepository(UserNetworkServiceMock(updateProfileResult = Result.failure(AuthError.SignedOut)), storage)

            runCatching { repository.updateProfile(null, null) }

            assertNull(storage.load())
            assertNull(repository.consumeSignOutReason())
        }

        @Test
        fun givenATransportError_whenReadingTheProfile_thenKeepsTheSession() = runTest {
            val repository = makeRepository(UserNetworkServiceMock(profileResult = Result.failure(AuthError.Transport)), storage)

            runCatching { repository.profile() }

            assertEquals(storedSession, storage.load())
        }
    }

    class Photo {
        private val storage = SessionStorageMock(storedSession)
        private val jpeg = byteArrayOf(9, 8, 7)
        private val ticket = AvatarUploadTicket("https://r2.example.com/put?sig=1", "avatars/usr_1/a.jpg")
        private val confirmed = Profile("ada@example.com", avatarUrl = "https://media.example.com/avatars/usr_1/a.jpg")

        @Test
        fun givenAJpeg_whenUploading_thenRequestsAnUploadPutsTheBytesThenConfirmsTheKey() = runTest {
            val service = UserNetworkServiceMock(avatarTicketResult = Result.success(ticket), confirmAvatarResult = Result.success(confirmed))
            val uploader = AvatarUploadServiceMock()

            val profile = makeRepository(service, storage, uploader).uploadAvatar(jpeg)

            assertEquals(confirmed, profile)
            assertEquals(listOf<Call>(Call.RequestAvatarUpload("image/jpeg", 3), Call.ConfirmAvatar("avatars/usr_1/a.jpg")), service.calls)
            val upload = uploader.uploads.single()
            assertEquals(ticket.uploadUrl, upload.uploadUrl)
            assertEquals("image/jpeg", upload.contentType)
            assertEquals(jpeg.toList(), upload.bytes.toList())
        }

        @Test
        fun givenTheStoragePutFails_whenUploading_thenNeverConfirmsAndThrowsTheFailure() = runTest {
            val service = UserNetworkServiceMock(avatarTicketResult = Result.success(ticket))
            val uploader = AvatarUploadServiceMock(Result.failure(AuthError.Transport))

            val error = runCatching { makeRepository(service, storage, uploader).uploadAvatar(jpeg) }.exceptionOrNull()

            assertEquals(AuthError.Transport, error)
            assertEquals(listOf<Call>(Call.RequestAvatarUpload("image/jpeg", 3)), service.calls)
        }

        @Test
        fun givenTheUploadRequestIsThrottled_whenUploading_thenNothingIsPutOrConfirmed() = runTest {
            val service = UserNetworkServiceMock(avatarTicketResult = Result.failure(AuthError.TooManyAttempts))
            val uploader = AvatarUploadServiceMock()

            val error = runCatching { makeRepository(service, storage, uploader).uploadAvatar(jpeg) }.exceptionOrNull()

            assertEquals(AuthError.TooManyAttempts, error)
            assertTrue(uploader.uploads.isEmpty())
            assertEquals(1, service.calls.size)
        }

        @Test
        fun givenTheConfirmIsRefused_whenUploading_thenThrowsItAndKeepsTheSession() = runTest {
            val service = UserNetworkServiceMock(
                avatarTicketResult = Result.success(ticket),
                confirmAvatarResult = Result.failure(AuthError.AvatarNotUploaded),
            )

            val error = runCatching { makeRepository(service, storage).uploadAvatar(jpeg) }.exceptionOrNull()

            assertEquals(AuthError.AvatarNotUploaded, error)
            assertEquals(storedSession, storage.load())
        }

        @Test
        fun givenMoreThan5Megabytes_whenUploading_thenThrowsUnsupportedPhotoAndSendsNothing() = runTest {
            val service = UserNetworkServiceMock()
            val uploader = AvatarUploadServiceMock()

            val error = runCatching { makeRepository(service, storage, uploader).uploadAvatar(ByteArray(5 * 1024 * 1024 + 1)) }.exceptionOrNull()

            assertEquals(AuthError.UnsupportedPhoto, error)
            assertTrue(service.calls.isEmpty())
            assertTrue(uploader.uploads.isEmpty())
        }

        @Test
        fun givenEmptyBytes_whenUploading_thenThrowsUnsupportedPhotoAndSendsNothing() = runTest {
            val service = UserNetworkServiceMock()

            val error = runCatching { makeRepository(service, storage).uploadAvatar(ByteArray(0)) }.exceptionOrNull()

            assertEquals(AuthError.UnsupportedPhoto, error)
            assertTrue(service.calls.isEmpty())
        }

        @Test
        fun givenExactly5Megabytes_whenUploading_thenItIsAccepted() = runTest {
            val service = UserNetworkServiceMock(avatarTicketResult = Result.success(ticket))

            makeRepository(service, storage).uploadAvatar(ByteArray(5 * 1024 * 1024))

            assertEquals(Call.RequestAvatarUpload("image/jpeg", 5 * 1024 * 1024), service.calls.first())
        }

        @Test
        fun givenAnExpiredSession_whenUploading_thenClearsTheSessionAndRecordsWhy() = runTest {
            val repository = makeRepository(UserNetworkServiceMock(avatarTicketResult = Result.failure(AuthError.SessionExpired)), storage)

            runCatching { repository.uploadAvatar(jpeg) }

            assertNull(storage.load())
            assertEquals(SignOutReason.SessionExpired, repository.consumeSignOutReason())
        }

        @Test
        fun givenAPhoto_whenRemovingIt_thenAsksTheNetworkService() = runTest {
            val service = UserNetworkServiceMock()

            makeRepository(service, storage).removeAvatar()

            assertEquals(listOf<Call>(Call.RemoveAvatar), service.calls)
        }

        @Test
        fun givenARejectedSession_whenRemovingThePhoto_thenClearsTheSessionSilently() = runTest {
            val repository = makeRepository(UserNetworkServiceMock(removeAvatarResult = Result.failure(AuthError.SignedOut)), storage)

            runCatching { repository.removeAvatar() }

            assertNull(storage.load())
            assertNull(repository.consumeSignOutReason())
        }

        @Test
        fun givenARemoveFailure_whenRemovingThePhoto_thenThrowsItAndKeepsTheSession() = runTest {
            val repository = makeRepository(UserNetworkServiceMock(removeAvatarResult = Result.failure(AuthError.StorageUnavailable)), storage)

            val error = runCatching { repository.removeAvatar() }.exceptionOrNull()

            assertEquals(AuthError.StorageUnavailable, error)
            assertEquals(storedSession, storage.load())
        }
    }

    class Refresh {
        private val storage = SessionStorageMock(storedSession)

        @Test
        fun givenValidSession_whenRefreshing_thenReturnsTheUserAndKeepsTheSession() = runTest {
            val user = makeRepository(UserNetworkServiceMock(), storage).refreshCurrentUser()

            assertEquals(User("ada@example.com"), user)
            assertEquals(storedSession, storage.session)
        }

        @Test
        fun givenSessionExpired_whenRefreshing_thenThrowsExpiredAndClears() = runTest {
            val error = runCatching { makeRepository(failing(AuthError.SessionExpired), storage).refreshCurrentUser() }
                .exceptionOrNull()

            assertEquals(AuthError.SessionExpired, error)
            assertNull(storage.session)
        }

        @Test
        fun givenOtherUnauthorized_whenRefreshing_thenThrowsSignedOutAndClears() = runTest {
            val error = runCatching { makeRepository(failing(AuthError.SignedOut), storage).refreshCurrentUser() }
                .exceptionOrNull()

            assertEquals(AuthError.SignedOut, error)
            assertNull(storage.session)
        }

        @Test
        fun givenTransportError_whenRefreshing_thenThrowsTransportAndKeepsTheSession() = runTest {
            val error = runCatching { makeRepository(failing(AuthError.Transport), storage).refreshCurrentUser() }
                .exceptionOrNull()

            assertEquals(AuthError.Transport, error)
            assertEquals(storedSession, storage.session)
        }

        @Test
        fun givenStorageReadError_whenRefreshing_thenThrowsTransportWithoutCallAndKeepsTheSession() = runTest {
            storage.loadError = IOException("unreadable")
            val network = UserNetworkServiceMock()

            val error = runCatching { makeRepository(network, storage).refreshCurrentUser() }.exceptionOrNull()

            assertEquals(AuthError.Transport, error)
            assertEquals(0, network.callCount)
            assertEquals(storedSession, storage.session)
        }

        @Test
        fun givenNoSession_whenRefreshing_thenThrowsSignedOutWithoutCall() = runTest {
            val network = UserNetworkServiceMock()

            val error = runCatching { makeRepository(network, SessionStorageMock()).refreshCurrentUser() }
                .exceptionOrNull()

            assertEquals(AuthError.SignedOut, error)
            assertEquals(0, network.callCount)
        }

        @Test
        fun givenLogOutAndLogInDuringRefresh_whenALateExpiredArrives_thenTheNewerSessionIsKept() = runTest {
            val network = failing(AuthError.SessionExpired).apply { gate = CompletableDeferred() }
            val repository = makeRepository(network, storage)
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
            val repository = makeRepository(failing(AuthError.SessionExpired), storage)
            runCatching { repository.refreshCurrentUser() }

            assertEquals(SignOutReason.SessionExpired, repository.consumeSignOutReason())
            assertNull(repository.consumeSignOutReason())
        }

        @Test
        fun givenSilentSignOut_whenConsuming_thenNull() = runTest {
            val repository = makeRepository(failing(AuthError.SignedOut), storage)
            runCatching { repository.refreshCurrentUser() }

            assertNull(repository.consumeSignOutReason())
        }

        @Test
        fun givenTransportError_whenConsuming_thenNull() = runTest {
            val repository = makeRepository(failing(AuthError.Transport), storage)
            runCatching { repository.refreshCurrentUser() }

            assertNull(repository.consumeSignOutReason())
        }

        @Test
        fun givenNothingRefreshed_whenConsuming_thenNull() = runTest {
            assertNull(makeRepository(UserNetworkServiceMock(), storage).consumeSignOutReason())
        }

        @Test
        fun givenSessionExpired_whenTheSignedOutStateIsPublished_thenTheReasonIsAlreadyRecorded() = runTest {
            val repository = makeRepository(failing(AuthError.SessionExpired), storage)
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
            val repository = makeRepository(UserNetworkServiceMock(), SessionStorageMock(storedSession))

            assertEquals(SessionState.SignedIn(User("ada@example.com")), repository.sessionStates().value)
        }
    }

    class LaunchCheck {
        private val repository = makeRepository(UserNetworkServiceMock(), SessionStorageMock(storedSession))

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
        private val repository = makeRepository(network, storage)

        @Test
        fun givenSuccess_whenChangingThePassword_thenSendsItAndRecordsTheStatusOnce() = runTest {
            repository.changePassword("old-secret1", newPassword)

            assertEquals(listOf<Call>(Call.ChangePassword("old-secret1", "new-secret1")), network.calls)
            assertEquals(ChangeStatus.PasswordChanged, repository.consumeChangeStatus())
            assertNull(repository.consumeChangeStatus())
        }

        @Test
        fun givenIncorrectPassword_whenChangingThePassword_thenThrowsAndRecordsNoStatus() = runTest {
            val repository = makeRepository(failingActions(AuthError.IncorrectPassword), storage)

            val error = runCatching { repository.changePassword("wrong", newPassword) }.exceptionOrNull()

            assertEquals(AuthError.IncorrectPassword, error)
            assertNull(repository.consumeChangeStatus())
            assertEquals(storedSession, storage.session)
        }

        @Test
        fun givenTransportError_whenChangingThePassword_thenKeepsTheSession() = runTest {
            val repository = makeRepository(failingActions(AuthError.Transport), storage)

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
            val repository = makeRepository(network, storage)

            repository.deleteUser("old-secret1")

            assertEquals(listOf<Call>(Call.DeleteUser("old-secret1")), network.calls)
            assertNull(storage.session)
            assertEquals(SignOutReason.UserDeleted, repository.consumeSignOutReason())
            assertNull(repository.consumeSignOutReason())
        }

        @Test
        fun givenSuccess_whenTheSignedOutStateIsPublished_thenTheReasonIsAlreadyRecorded() = runTest {
            val repository = makeRepository(UserNetworkServiceMock(), storage)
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
                val repository = makeRepository(failingActions(failure), storage)

                val error = runCatching { repository.deleteUser("old-secret1") }.exceptionOrNull()

                assertEquals(failure, error)
                assertEquals("$failure", storedSession, storage.session)
                assertNull(repository.consumeSignOutReason())
            }
        }

        @Test
        fun givenSessionExpired_whenDeletingTheUser_thenEndsTheSessionAsExpired() = runTest {
            val repository = makeRepository(failingActions(AuthError.SessionExpired), storage)

            val error = runCatching { repository.deleteUser("old-secret1") }.exceptionOrNull()

            assertEquals(AuthError.SessionExpired, error)
            assertNull(storage.session)
            assertEquals(SignOutReason.SessionExpired, repository.consumeSignOutReason())
        }

        @Test
        fun givenSignedOut_whenDeletingTheUser_thenEndsTheSessionSilently() = runTest {
            val repository = makeRepository(failingActions(AuthError.SignedOut), storage)

            runCatching { repository.deleteUser("old-secret1") }

            assertNull(storage.session)
            assertNull(repository.consumeSignOutReason())
        }

        @Test
        fun givenASessionReplacedMeanwhile_whenTheDeletionAnswersLate_thenTheNewerSessionIsKept() = runTest {
            val network = UserNetworkServiceMock().apply { gate = CompletableDeferred() }
            val repository = makeRepository(network, storage)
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
        private val repository = makeRepository(network, storage)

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
            val repository = makeRepository(failingActions(AuthError.EmailTaken), storage)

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
        private val repository = makeRepository(network, storage)

        @Test
        fun givenARightCode_whenConfirming_thenSavesTheSameTokenWithTheNewEmail() = runTest {
            repository.requestEmailChange(newEmail, "old-secret1")

            repository.confirmEmailChange(code)

            assertEquals(Call.ConfirmEmailChange("123456"), network.calls.last())
            assertEquals(Session("tok_abc123", "new@example.com"), storage.session)
        }

        @Test
        fun givenAnOpenStream_whenConfirmingAnEmailChange_thenTheNextStreamEventReachesProfileStates() = runTest(UnconfinedTestDispatcher()) {
            val ada = Profile("ada@example.com", "ada", "Ada Lovelace", null)
            val renamed = ada.copy(email = "new@example.com", username = "countess")
            val first = CompletableDeferred<Unit>()
            val second = CompletableDeferred<Unit>()
            val network = UserNetworkServiceMock().apply {
                eventsFlow = flow {
                    emit(ProfileStreamEvent.Profile(ada))
                    first.await()
                    emit(ProfileStreamEvent.Profile(renamed))
                    second.await()
                }
            }
            val repository = makeRepository(network, storage)
            val following = launch { repository.followProfileEvents {} }
            repository.requestEmailChange(newEmail, "old-secret1")

            repository.confirmEmailChange(code)
            first.complete(Unit)

            assertEquals(renamed, repository.profileStates().value)
            second.complete(Unit)
            following.join()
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
            val repository = makeRepository(UserNetworkServiceMock(confirmResult = Result.failure(AuthError.IncorrectCode)), storage)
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
            val repository = makeRepository(network, storage)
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
            val repository = makeRepository(failingActions(AuthError.SessionExpired), storage)

            val error = runCatching { repository.changePassword("old-secret1", newPassword) }.exceptionOrNull()

            assertEquals(AuthError.SessionExpired, error)
            assertNull(storage.session)
            assertEquals(SignOutReason.SessionExpired, repository.consumeSignOutReason())
        }

        @Test
        fun givenSessionExpired_whenEachActionRuns_thenEachThrowsExpired() = runTest {
            val repository = makeRepository(failingActions(AuthError.SessionExpired), storage)

            assertEquals(List(5) { AuthError.SessionExpired }, repository.everyAction())
        }

        @Test
        fun givenSignedOut_whenAnActionRuns_thenClearsTheSessionWithoutAReason() = runTest {
            val repository = makeRepository(failingActions(AuthError.SignedOut), storage)

            val error = runCatching { repository.changePassword("old-secret1", newPassword) }.exceptionOrNull()

            assertEquals(AuthError.SignedOut, error)
            assertNull(storage.session)
            assertNull(repository.consumeSignOutReason())
        }

        @Test
        fun givenAPendingChange_whenTheSessionEnds_thenThePendingChangeIsDropped() = runTest {
            val repository = makeRepository(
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
            val repository = makeRepository(UserNetworkServiceMock(devicesResult = Result.success(devices)), storage)

            assertEquals(devices, repository.devices())
            assertEquals(storedSession, storage.session)
        }

        @Test
        fun givenSuccess_whenLoggingOutDevices_thenSendsEachCallAndKeepsTheSession() = runTest {
            val network = UserNetworkServiceMock()
            val repository = makeRepository(network, storage)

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
                val repository = makeRepository(network, storage)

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
            val repository = makeRepository(network, storage)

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
                val repository = makeRepository(network, storage)

                assertEquals(failure, runCatching { repository.devices() }.exceptionOrNull())
                assertEquals(failure, runCatching { repository.logOutDevice("ses_other") }.exceptionOrNull())
                assertEquals(failure, runCatching { repository.logOutOtherDevices() }.exceptionOrNull())
                assertEquals(storedSession, storage.session)
            }
        }
    }

    class TwoFactor {
        private val storage = SessionStorageMock(storedSession)

        @Test
        fun givenPasskeys_whenReadingTheStatus_thenReturnsItAndKeepsTheSession() = runTest {
            val network = UserNetworkServiceMock(twoFactorResult = Result.success(TwoFactorStatus(passkeyCount = 2)))
            val repository = makeRepository(network, storage)

            assertEquals(TwoFactorStatus(passkeyCount = 2), repository.twoFactorStatus())
            assertEquals(listOf<Call>(Call.TwoFactorStatus), network.calls)
            assertEquals(storedSession, storage.session)
        }

        @Test
        fun givenSessionExpired_whenReadingTheStatus_thenEndsTheSessionAsExpired() = runTest {
            val repository = makeRepository(UserNetworkServiceMock(twoFactorResult = Result.failure(AuthError.SessionExpired)), storage)

            val error = runCatching { repository.twoFactorStatus() }.exceptionOrNull()

            assertEquals(AuthError.SessionExpired, error)
            assertNull(storage.session)
            assertEquals(SignOutReason.SessionExpired, repository.consumeSignOutReason())
        }

        @Test
        fun givenTransportOrUnexpectedFailure_whenReadingTheStatus_thenSurfacesItAndKeepsTheSession() = runTest {
            for (failure in listOf(AuthError.Transport, AuthError.Unexpected)) {
                val repository = makeRepository(UserNetworkServiceMock(twoFactorResult = Result.failure(failure)), storage)

                assertEquals(failure, runCatching { repository.twoFactorStatus() }.exceptionOrNull())
                assertEquals(storedSession, storage.session)
            }
        }
    }
}
