package com.harness.app.screens.profile

import com.harness.app.app.main.AppRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.CredentialsError
import com.harness.app.core.model.Profile
import com.harness.app.mock.app.NavigatorMock
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.UserRepositoryMock
import com.harness.app.mock.repository.UserRepositoryMock.Call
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

            val viewModel = ProfileViewModel(repository, NavigatorMock())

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
            val viewModel = ProfileViewModel(UserRepositoryMock(profile = Profile("ada@example.com")), NavigatorMock())

            assertEquals("", viewModel.state.value.username)
            assertEquals("", viewModel.state.value.fullName)
        }

        @Test
        fun givenTheReadInFlight_whenOpened_thenIsLoadingAndCannotSave() = runTest {
            val repository = UserRepositoryMock(profile = savedProfile).also { it.gate = CompletableDeferred() }

            val viewModel = ProfileViewModel(repository, NavigatorMock())

            assertTrue(viewModel.state.value.isLoading)
            assertFalse(viewModel.state.value.canSave)
            repository.gate!!.complete(Unit)
            assertFalse(viewModel.state.value.isLoading)
        }

        @Test
        fun givenAReadFailure_whenOpened_thenShowsTheErrorAndStopsLoading() = runTest {
            val repository = UserRepositoryMock(profileError = AuthError.Transport)

            val viewModel = ProfileViewModel(repository, NavigatorMock())

            assertEquals(AuthError.Transport, viewModel.state.value.error)
            assertFalse(viewModel.state.value.isLoading)
        }

        @Test
        fun givenAnEndedSession_whenOpened_thenShowsNoError() = runTest {
            val repository = UserRepositoryMock(profileError = AuthError.SessionExpired)

            val viewModel = ProfileViewModel(repository, NavigatorMock())

            assertNull(viewModel.state.value.error)
        }
    }

    class Changes {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val viewModel by lazy { ProfileViewModel(UserRepositoryMock(profile = savedProfile), NavigatorMock()) }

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
        private val viewModel by lazy { ProfileViewModel(UserRepositoryMock(profile = savedProfile), NavigatorMock()) }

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

    class Save {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val repository = UserRepositoryMock(profile = savedProfile)
        private val navigator = NavigatorMock<AppRoute>()
        private val viewModel by lazy { ProfileViewModel(repository, navigator) }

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
        private val viewModel by lazy { ProfileViewModel(repository, navigator) }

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

            ProfileViewModel(UserRepositoryMock(profile = savedProfile), navigator).back()

            assertEquals(1, navigator.popCount)
        }
    }
}
