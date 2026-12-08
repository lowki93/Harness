package com.harness.app.screens.profile

import com.harness.app.app.main.AppRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.CredentialsError
import com.harness.app.core.model.Profile
import com.harness.app.mock.app.NavigatorMock
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.UserRepositoryMock
import com.harness.app.mock.repository.UserRepositoryMock.Call
import com.harness.app.mock.services.image.AvatarImageProcessorMock
import com.harness.app.core.services.image.PickedPhoto
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private val savedProfile = Profile("ada@example.com", "ada", "Ada Lovelace", "https://media.example.com/a.jpg")

@RunWith(Enclosed::class)
class ProfileViewModelTests {

    class Loading {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenASavedProfile_whenOpened_thenPrefillsBothFieldsAndKeepsSaveDisabled() = runTest {
            val repository = UserRepositoryMock(profile = savedProfile)

            val viewModel = ProfileViewModel(repository, AvatarImageProcessorMock(), NavigatorMock())

            val state = viewModel.state.value
            assertEquals("ada", state.username)
            assertEquals("Ada Lovelace", state.fullName)
            assertEquals(savedProfile, state.profile)
            assertFalse(state.isLoading)
            assertFalse(state.canSave)
            assertEquals(listOf<Call>(Call.ReadProfile), repository.calls)
        }

        @Test
        fun givenNoProfileFields_whenOpened_thenFieldsAreEmpty() = runTest {
            val viewModel = ProfileViewModel(UserRepositoryMock(profile = Profile("ada@example.com")), AvatarImageProcessorMock(), NavigatorMock())

            assertEquals("", viewModel.state.value.username)
            assertEquals("", viewModel.state.value.fullName)
        }

        @Test
        fun givenTheReadInFlight_whenOpened_thenIsLoadingAndCannotSave() = runTest {
            val repository = UserRepositoryMock(profile = savedProfile).also { it.gate = CompletableDeferred() }

            val viewModel = ProfileViewModel(repository, AvatarImageProcessorMock(), NavigatorMock())

            assertTrue(viewModel.state.value.isLoading)
            assertFalse(viewModel.state.value.canSave)
            repository.gate!!.complete(Unit)
            assertFalse(viewModel.state.value.isLoading)
        }

        @Test
        fun givenAReadFailure_whenOpened_thenShowsTheErrorAndStopsLoading() = runTest {
            val repository = UserRepositoryMock(profileError = AuthError.Transport)

            val viewModel = ProfileViewModel(repository, AvatarImageProcessorMock(), NavigatorMock())

            assertEquals(AuthError.Transport, viewModel.state.value.error)
            assertFalse(viewModel.state.value.isLoading)
        }

        @Test
        fun givenAnEndedSession_whenOpened_thenShowsNoError() = runTest {
            val repository = UserRepositoryMock(profileError = AuthError.SessionExpired)

            val viewModel = ProfileViewModel(repository, AvatarImageProcessorMock(), NavigatorMock())

            assertNull(viewModel.state.value.error)
        }
    }

    class Photo {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val picked = PickedPhoto("content://media/picker/1")
        private val oldUrl = "https://media.example.com/a.jpg"

        @Test
        fun givenAPickedPhoto_whenUploaded_thenTheAvatarSwitchesAndTheUpdateIsAnnounced() = runTest {
            val repository = UserRepositoryMock(profile = savedProfile)
            val processor = AvatarImageProcessorMock(Result.success(byteArrayOf(5, 6)))
            val viewModel = ProfileViewModel(repository, processor, NavigatorMock())

            viewModel.onPhotoPicked(picked)

            assertEquals(listOf(picked), processor.photos)
            assertEquals(listOf(2), repository.calls.filterIsInstance<Call.UploadAvatar>().map { it.bytes.size })
            assertEquals("https://media.example.com/avatars/usr_1/new.jpg", viewModel.state.value.profile?.avatarUrl)
            assertEquals(PhotoStatus.Updated, viewModel.state.value.photoStatus)
            assertNull(viewModel.state.value.photoError)
        }

        @Test
        fun givenTheUploadInFlight_whenWaiting_thenSpinnerShowsAndTheOldAvatarStays() = runTest {
            val repository = UserRepositoryMock(profile = savedProfile)
            val viewModel = ProfileViewModel(repository, AvatarImageProcessorMock(), NavigatorMock())
            repository.gate = CompletableDeferred()

            viewModel.onPhotoPicked(picked)

            assertEquals(PhotoStatus.Uploading, viewModel.state.value.photoStatus)
            assertTrue(viewModel.state.value.isPhotoBusy)
            assertEquals(oldUrl, viewModel.state.value.profile?.avatarUrl)
            repository.gate!!.complete(Unit)
            assertFalse(viewModel.state.value.isPhotoBusy)
        }

        @Test
        fun givenAnUploadInFlight_whenPickingAnotherPhotoOrSaving_thenIsIgnored() = runTest {
            val repository = UserRepositoryMock(profile = savedProfile)
            val processor = AvatarImageProcessorMock()
            val viewModel = ProfileViewModel(repository, processor, NavigatorMock())
            repository.gate = CompletableDeferred()
            viewModel.onPhotoPicked(picked)
            viewModel.onUsernameChange("ada2")

            viewModel.onPhotoPicked(PickedPhoto("content://media/picker/2"))
            viewModel.save()

            assertEquals(listOf(picked), processor.photos)
            assertFalse(viewModel.state.value.canSave)
            assertEquals(0, repository.calls.count { it is Call.UpdateProfile })
        }

        @Test
        fun givenAFailedUpload_whenItEnds_thenTheOldAvatarStaysWithTheErrorAndARetry() = runTest {
            val repository = UserRepositoryMock(profile = savedProfile, actionError = AuthError.Transport)
            val viewModel = ProfileViewModel(repository, AvatarImageProcessorMock(), NavigatorMock())

            viewModel.onPhotoPicked(picked)

            assertEquals(oldUrl, viewModel.state.value.profile?.avatarUrl)
            assertEquals(AuthError.Transport, viewModel.state.value.photoError)
            assertNull(viewModel.state.value.photoStatus)
            assertTrue(viewModel.state.value.canRetryPhoto)
        }

        @Test
        fun givenAFailedUpload_whenRetrying_thenUploadsTheSamePhotoAgainWithoutProcessingItTwice() = runTest {
            val repository = UserRepositoryMock(profile = savedProfile, actionError = AuthError.Transport)
            val processor = AvatarImageProcessorMock()
            val viewModel = ProfileViewModel(repository, processor, NavigatorMock())
            viewModel.onPhotoPicked(picked)
            repository.actionError = null

            viewModel.retryPhoto()

            assertEquals(1, processor.photos.size)
            assertEquals(2, repository.calls.count { it is Call.UploadAvatar })
            assertNull(viewModel.state.value.photoError)
            assertEquals(PhotoStatus.Updated, viewModel.state.value.photoStatus)
            assertEquals("https://media.example.com/avatars/usr_1/new.jpg", viewModel.state.value.profile?.avatarUrl)
        }

        @Test
        fun givenTheUploadIsThrottled_whenItEnds_thenShowsTooManyAttemptsAndKeepsTheAvatar() = runTest {
            val repository = UserRepositoryMock(profile = savedProfile, actionError = AuthError.TooManyAttempts)
            val viewModel = ProfileViewModel(repository, AvatarImageProcessorMock(), NavigatorMock())

            viewModel.onPhotoPicked(picked)

            assertEquals(AuthError.TooManyAttempts, viewModel.state.value.photoError)
            assertEquals(oldUrl, viewModel.state.value.profile?.avatarUrl)
        }

        @Test
        fun givenAPhotoThatCannotBeDecoded_whenPicked_thenShowsTheLimitErrorWithoutUploadingOrRetry() = runTest {
            val repository = UserRepositoryMock(profile = savedProfile)
            val processor = AvatarImageProcessorMock(Result.failure(AuthError.UnsupportedPhoto))
            val viewModel = ProfileViewModel(repository, processor, NavigatorMock())

            viewModel.onPhotoPicked(picked)

            assertEquals(AuthError.UnsupportedPhoto, viewModel.state.value.photoError)
            assertFalse(viewModel.state.value.canRetryPhoto)
            assertEquals(oldUrl, viewModel.state.value.profile?.avatarUrl)
            assertTrue(repository.calls.none { it is Call.UploadAvatar })
        }

        @Test
        fun givenAnEarlierError_whenPickingAnotherPhoto_thenTheErrorGoesAway() = runTest {
            val repository = UserRepositoryMock(profile = savedProfile, actionError = AuthError.Transport)
            val viewModel = ProfileViewModel(repository, AvatarImageProcessorMock(), NavigatorMock())
            viewModel.onPhotoPicked(picked)
            repository.actionError = null

            viewModel.onPhotoPicked(PickedPhoto("content://media/picker/2"))

            assertNull(viewModel.state.value.photoError)
        }

        @Test
        fun givenTheUserCancelsThePicker_whenNoPhotoComes_thenNothingChanges() = runTest {
            val repository = UserRepositoryMock(profile = savedProfile)
            val viewModel = ProfileViewModel(repository, AvatarImageProcessorMock(), NavigatorMock())

            viewModel.onPhotoPicked(null)

            assertNull(viewModel.state.value.photoStatus)
            assertTrue(repository.calls.none { it is Call.UploadAvatar })
        }

        @Test
        fun givenAnEndedSession_whenUploading_thenShowsNoError() = runTest {
            val repository = UserRepositoryMock(profile = savedProfile, actionError = AuthError.SessionExpired)
            val viewModel = ProfileViewModel(repository, AvatarImageProcessorMock(), NavigatorMock())

            viewModel.onPhotoPicked(picked)

            assertNull(viewModel.state.value.photoError)
            assertNull(viewModel.state.value.photoStatus)
        }

        @Test
        fun givenAnUploadThatEnds_whenTheNameWasEditedMeanwhile_thenTheEditIsKept() = runTest {
            val repository = UserRepositoryMock(profile = savedProfile)
            val viewModel = ProfileViewModel(repository, AvatarImageProcessorMock(), NavigatorMock())
            viewModel.onUsernameChange("ada2")

            viewModel.onPhotoPicked(picked)

            assertEquals("ada2", viewModel.state.value.username)
            assertTrue(viewModel.state.value.canSave)
        }
    }

    class RemovePhoto {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenAPhoto_whenChoosingRemove_thenAsksForConfirmationAndRemovesNothingYet() = runTest {
            val repository = UserRepositoryMock(profile = savedProfile)
            val viewModel = ProfileViewModel(repository, AvatarImageProcessorMock(), NavigatorMock())

            viewModel.onRemovePhotoClick()

            assertTrue(viewModel.state.value.isRemoveConfirmationShown)
            assertTrue(repository.calls.none { it is Call.RemoveAvatar })
        }

        @Test
        fun givenTheConfirmation_whenCancelling_thenNothingChanges() = runTest {
            val repository = UserRepositoryMock(profile = savedProfile)
            val viewModel = ProfileViewModel(repository, AvatarImageProcessorMock(), NavigatorMock())
            viewModel.onRemovePhotoClick()

            viewModel.onRemovePhotoDismissed()

            assertFalse(viewModel.state.value.isRemoveConfirmationShown)
            assertEquals(savedProfile.avatarUrl, viewModel.state.value.profile?.avatarUrl)
            assertTrue(repository.calls.none { it is Call.RemoveAvatar })
        }

        @Test
        fun givenTheConfirmation_whenConfirming_thenRemovesThePhotoAndShowsInitials() = runTest {
            val repository = UserRepositoryMock(profile = savedProfile)
            val viewModel = ProfileViewModel(repository, AvatarImageProcessorMock(), NavigatorMock())
            viewModel.onRemovePhotoClick()

            viewModel.onRemovePhotoConfirmed()

            assertFalse(viewModel.state.value.isRemoveConfirmationShown)
            assertNull(viewModel.state.value.profile?.avatarUrl)
            assertEquals("AL", viewModel.state.value.profile?.initials)
            assertEquals(PhotoStatus.Removed, viewModel.state.value.photoStatus)
            assertEquals(listOf<Call>(Call.ReadProfile, Call.RemoveAvatar), repository.calls)
        }

        @Test
        fun givenARemovalInFlight_whenWaiting_thenIsBusyAndKeepsThePhotoUntilItEnds() = runTest {
            val repository = UserRepositoryMock(profile = savedProfile)
            val viewModel = ProfileViewModel(repository, AvatarImageProcessorMock(), NavigatorMock())
            repository.gate = CompletableDeferred()

            viewModel.onRemovePhotoConfirmed()

            assertEquals(PhotoStatus.Removing, viewModel.state.value.photoStatus)
            assertTrue(viewModel.state.value.isPhotoBusy)
            assertEquals(savedProfile.avatarUrl, viewModel.state.value.profile?.avatarUrl)
            repository.gate!!.complete(Unit)
            assertNull(viewModel.state.value.profile?.avatarUrl)
        }

        @Test
        fun givenARemovalFailure_whenItEnds_thenKeepsThePhotoWithTheErrorAndRetryRemovesAgain() = runTest {
            val repository = UserRepositoryMock(profile = savedProfile)
            val viewModel = ProfileViewModel(repository, AvatarImageProcessorMock(), NavigatorMock())
            repository.actionError = AuthError.StorageUnavailable

            viewModel.onRemovePhotoConfirmed()

            assertEquals(AuthError.StorageUnavailable, viewModel.state.value.photoError)
            assertEquals(savedProfile.avatarUrl, viewModel.state.value.profile?.avatarUrl)
            assertTrue(viewModel.state.value.canRetryPhoto)
            repository.actionError = null

            viewModel.retryPhoto()

            assertNull(viewModel.state.value.photoError)
            assertNull(viewModel.state.value.profile?.avatarUrl)
        }

        @Test
        fun givenNoPhoto_whenChoosingRemove_thenNothingIsAsked() = runTest {
            val viewModel = ProfileViewModel(UserRepositoryMock(profile = Profile("ada@example.com")), AvatarImageProcessorMock(), NavigatorMock())

            viewModel.onRemovePhotoClick()

            assertFalse(viewModel.state.value.isRemoveConfirmationShown)
            assertFalse(viewModel.state.value.hasPhoto)
        }

        @Test
        fun givenAPhotoActionInFlight_whenChoosingRemove_thenIsIgnored() = runTest {
            val repository = UserRepositoryMock(profile = savedProfile)
            val viewModel = ProfileViewModel(repository, AvatarImageProcessorMock(), NavigatorMock())
            repository.gate = CompletableDeferred()
            viewModel.onPhotoPicked(PickedPhoto("content://media/picker/1"))

            viewModel.onRemovePhotoClick()

            assertFalse(viewModel.state.value.isRemoveConfirmationShown)
        }
    }

    class Changes {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val viewModel by lazy { ProfileViewModel(UserRepositoryMock(profile = savedProfile), AvatarImageProcessorMock(), NavigatorMock()) }

        @Test
        fun givenAChangedUsername_thenCanSave() {
            viewModel.onUsernameChange("ada2")

            assertTrue(viewModel.state.value.canSave)
        }

        @Test
        fun givenAChangedFullName_thenCanSave() {
            viewModel.onFullNameChange("Ada")

            assertTrue(viewModel.state.value.canSave)
        }

        @Test
        fun givenTheSameUsernameInAnotherCase_thenCannotSave() {
            viewModel.onUsernameChange("ADA ")

            assertFalse(viewModel.state.value.canSave)
        }

        @Test
        fun givenAChangeThenTheOriginalValue_thenCannotSave() {
            viewModel.onFullNameChange("Ada")
            viewModel.onFullNameChange("Ada Lovelace")

            assertFalse(viewModel.state.value.canSave)
        }

        @Test
        fun givenAClearedField_thenCanSave() {
            viewModel.onUsernameChange("")

            assertTrue(viewModel.state.value.canSave)
        }
    }

    class Validation {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val viewModel by lazy { ProfileViewModel(UserRepositoryMock(profile = savedProfile), AvatarImageProcessorMock(), NavigatorMock()) }

        @Test
        fun givenAnInvalidUsername_whenLeavingTheField_thenShowsInvalidUsername() {
            viewModel.onUsernameChange("a b")

            viewModel.onFieldBlur(ProfileViewModel.Field.Username)

            assertEquals(CredentialsError.InvalidUsername, viewModel.state.value.usernameError)
        }

        @Test
        fun givenAnUntouchedField_whenLeavingIt_thenShowsNoError() {
            viewModel.onFieldBlur(ProfileViewModel.Field.Username)

            assertNull(viewModel.state.value.usernameError)
        }

        @Test
        fun givenATooLongFullName_whenLeavingTheField_thenShowsInvalidFullName() {
            viewModel.onFullNameChange("a".repeat(51))

            viewModel.onFieldBlur(ProfileViewModel.Field.FullName)

            assertEquals(CredentialsError.InvalidFullName, viewModel.state.value.fullNameError)
        }

        @Test
        fun givenAShownError_whenTheValueBecomesValid_thenTheErrorGoesAway() {
            viewModel.onUsernameChange("a b")
            viewModel.onFieldBlur(ProfileViewModel.Field.Username)

            viewModel.onUsernameChange("ab_c")

            assertNull(viewModel.state.value.usernameError)
        }

        @Test
        fun givenABlankField_whenLeavingIt_thenItIsValidBecauseItClears() {
            viewModel.onUsernameChange("   ")
            viewModel.onFieldBlur(ProfileViewModel.Field.Username)

            assertNull(viewModel.state.value.usernameError)
        }
    }

    class LiveUpdates {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val repository = UserRepositoryMock(profile = savedProfile)
        private val viewModel by lazy { ProfileViewModel(repository, AvatarImageProcessorMock(), NavigatorMock()) }

        @Test
        fun givenNoEdits_whenAChangeArrives_thenEveryFieldShowsTheNewValue() = runTest {
            viewModel

            repository.profileStore.value = savedProfile.copy(username = "grace", fullName = "Grace Hopper")

            assertEquals("grace", viewModel.state.value.username)
            assertEquals("Grace Hopper", viewModel.state.value.fullName)
            assertEquals("grace", viewModel.state.value.profile?.username)
            assertFalse(viewModel.state.value.canSave)
        }

        @Test
        fun givenAnEditedFullName_whenAUsernameChangeArrives_thenTheUsernameUpdatesAndTheEditIsKept() = runTest {
            viewModel.onFullNameChange("Ada L.")

            repository.profileStore.value = savedProfile.copy(username = "grace", fullName = "Someone Else")

            assertEquals("grace", viewModel.state.value.username)
            assertEquals("Ada L.", viewModel.state.value.fullName)
            assertTrue(viewModel.state.value.canSave)
        }

        @Test
        fun givenAnEditAndAChangeFromAnotherDevice_whenSaving_thenTheUsersValuesAreSent() = runTest {
            viewModel.onFullNameChange("Ada L.")
            repository.profileStore.value = savedProfile.copy(username = "grace")

            viewModel.save()

            assertEquals(Call.UpdateProfile("grace", "Ada L."), repository.calls.last())
        }

        @Test
        fun givenAChangeArrives_thenNoErrorOrBannerAppears() = runTest {
            viewModel.onFullNameChange("Ada L.")

            repository.profileStore.value = savedProfile.copy(username = "grace")

            assertNull(viewModel.state.value.error)
            assertNull(viewModel.state.value.usernameError)
            assertNull(viewModel.state.value.photoStatus)
        }

        @Test
        fun givenAnAvatarChangeOnAnotherDevice_whenItArrives_thenTheAvatarFollows() = runTest {
            viewModel

            repository.profileStore.value = savedProfile.copy(avatarUrl = null)

            assertFalse(viewModel.state.value.hasPhoto)
        }
    }

    class Save {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val repository = UserRepositoryMock(profile = savedProfile)
        private val navigator = NavigatorMock<AppRoute>()
        private val viewModel by lazy { ProfileViewModel(repository, AvatarImageProcessorMock(), navigator) }

        @Test
        fun givenBothFieldsChanged_whenSaving_thenSendsThemNormalizedAndGoesBack() = runTest {
            viewModel.onUsernameChange(" Kevin_B ")
            viewModel.onFullNameChange("  Kevin B  ")

            viewModel.save()

            assertEquals(Call.UpdateProfile("kevin_b", "Kevin B"), repository.calls.last())
            assertEquals(1, navigator.popCount)
        }

        @Test
        fun givenClearedFields_whenSaving_thenSendsNulls() = runTest {
            viewModel.onUsernameChange("")
            viewModel.onFullNameChange("   ")

            viewModel.save()

            assertEquals(Call.UpdateProfile(null, null), repository.calls.last())
        }

        @Test
        fun givenOneInvalidFieldAmongTwoChanges_whenSaving_thenNothingIsSentAndEachInvalidFieldShowsItsError() = runTest {
            viewModel.onUsernameChange("a b")
            viewModel.onFullNameChange("a".repeat(51))

            viewModel.save()

            assertEquals(CredentialsError.InvalidUsername, viewModel.state.value.usernameError)
            assertEquals(CredentialsError.InvalidFullName, viewModel.state.value.fullNameError)
            assertEquals(listOf<Call>(Call.ReadProfile), repository.calls)
            assertEquals(0, navigator.popCount)
        }

        @Test
        fun givenOnlyTheUsernameInvalid_whenSaving_thenOnlyItShowsAnError() = runTest {
            viewModel.onUsernameChange("a b")
            viewModel.onFullNameChange("Ada")

            viewModel.save()

            assertEquals(CredentialsError.InvalidUsername, viewModel.state.value.usernameError)
            assertNull(viewModel.state.value.fullNameError)
        }

        @Test
        fun givenNothingChanged_whenSaving_thenSendsNothing() = runTest {
            viewModel.save()

            assertEquals(listOf<Call>(Call.ReadProfile), repository.calls)
        }

        @Test
        fun givenASaveInFlight_whenSavingAgain_thenSendsOnlyOnce() = runTest {
            viewModel.onFullNameChange("Ada")
            repository.gate = CompletableDeferred()

            viewModel.save()
            viewModel.save()

            assertTrue(viewModel.state.value.isSubmitting)
            assertEquals(1, repository.calls.count { it is Call.UpdateProfile })
            repository.gate!!.complete(Unit)
            assertFalse(viewModel.state.value.isSubmitting)
        }
    }

    class SaveFailures {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val repository = UserRepositoryMock(profile = savedProfile)
        private val navigator = NavigatorMock<AppRoute>()
        private val viewModel by lazy { ProfileViewModel(repository, AvatarImageProcessorMock(), navigator) }

        @Test
        fun givenAUsernameTaken_whenSaving_thenShowsItUnderTheUsernameAndStays() = runTest {
            viewModel.onUsernameChange("admin")
            repository.actionError = AuthError.UsernameTaken

            viewModel.save()

            assertTrue(viewModel.state.value.isUsernameTaken)
            assertNull(viewModel.state.value.error)
            assertEquals(0, navigator.popCount)
            assertFalse(viewModel.state.value.isSubmitting)
        }

        @Test
        fun givenAUsernameTaken_whenEditingTheUsername_thenTheMessageGoesAway() = runTest {
            viewModel.onUsernameChange("admin")
            repository.actionError = AuthError.UsernameTaken
            viewModel.save()

            viewModel.onUsernameChange("admin2")

            assertFalse(viewModel.state.value.isUsernameTaken)
        }

        @Test
        fun givenAnotherFailure_whenSaving_thenShowsTheBannerAndKeepsTheForm() = runTest {
            viewModel.onFullNameChange("Ada")
            repository.actionError = AuthError.Transport

            viewModel.save()

            assertEquals(AuthError.Transport, viewModel.state.value.error)
            assertEquals("Ada", viewModel.state.value.fullName)
            assertEquals(0, navigator.popCount)
        }

        @Test
        fun givenAnEndedSession_whenSaving_thenShowsNoMessage() = runTest {
            viewModel.onFullNameChange("Ada")
            repository.actionError = AuthError.SessionExpired

            viewModel.save()

            assertNull(viewModel.state.value.error)
            assertFalse(viewModel.state.value.isUsernameTaken)
        }
    }

    class Back {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenTheBackButton_thenPopsTheRoute() {
            val navigator = NavigatorMock<AppRoute>()

            ProfileViewModel(UserRepositoryMock(profile = savedProfile), AvatarImageProcessorMock(), navigator).back()

            assertEquals(1, navigator.popCount)
        }
    }
}
