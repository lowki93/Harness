package com.harness.app.screens.changepassword

import com.harness.app.app.main.AppRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.CredentialsError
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

private fun ChangePasswordViewModel.fill(current: String = "old-secret1", new: String = "new-secret1", confirmation: String = new) {
    onCurrentPasswordChange(current)
    onNewPasswordChange(new)
    onConfirmationChange(confirmation)
}

@RunWith(Enclosed::class)
class ChangePasswordViewModelTests {

    class Validation {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val repository = UserRepositoryMock()
        private val viewModel by lazy { ChangePasswordViewModel(repository, NavigatorMock()) }

        @Test
        fun givenAFreshForm_thenCannotSubmit() {
            assertFalse(viewModel.state.value.canSubmit)
        }

        @Test
        fun givenAValidForm_thenCanSubmit() {
            viewModel.fill()

            assertTrue(viewModel.state.value.canSubmit)
        }

        @Test
        fun givenATooShortNewPassword_whenLeavingTheField_thenShowsInvalidPasswordAndCannotSubmit() {
            viewModel.fill(new = "short", confirmation = "short")

            viewModel.onFieldBlur(ChangePasswordViewModel.Field.New)

            assertEquals(CredentialsError.InvalidPassword, viewModel.state.value.newPasswordError)
            assertFalse(viewModel.state.value.canSubmit)
        }

        @Test
        fun givenAShownError_whenTheValueBecomesValid_thenTheErrorGoesAway() {
            viewModel.fill(new = "short", confirmation = "short")
            viewModel.onFieldBlur(ChangePasswordViewModel.Field.New)

            viewModel.onNewPasswordChange("new-secret1")

            assertNull(viewModel.state.value.newPasswordError)
        }

        @Test
        fun givenADifferentConfirmation_whenLeavingTheField_thenShowsPasswordsDiffer() {
            viewModel.fill(confirmation = "other-secret")

            viewModel.onFieldBlur(ChangePasswordViewModel.Field.Confirmation)

            assertEquals(CredentialsError.PasswordsDiffer, viewModel.state.value.confirmationError)
        }

        @Test
        fun givenAnEmptyCurrentPassword_whenLeavingTheField_thenShowsMissingPassword() {
            viewModel.onCurrentPasswordChange("x")
            viewModel.onCurrentPasswordChange("")

            viewModel.onFieldBlur(ChangePasswordViewModel.Field.Current)

            assertEquals(CredentialsError.MissingPassword, viewModel.state.value.currentPasswordError)
        }

        @Test
        fun givenAnUntouchedField_whenLeavingIt_thenShowsNoError() {
            viewModel.onFieldBlur(ChangePasswordViewModel.Field.New)

            assertNull(viewModel.state.value.newPasswordError)
        }

        @Test
        fun givenAnInvalidForm_whenSubmitting_thenShowsEveryErrorAndMakesNoCall() = runTest {
            viewModel.submit()

            assertEquals(CredentialsError.MissingPassword, viewModel.state.value.currentPasswordError)
            assertEquals(CredentialsError.InvalidPassword, viewModel.state.value.newPasswordError)
            assertTrue(repository.calls.isEmpty())
        }
    }

    class Submit {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val navigator = NavigatorMock<AppRoute>()

        @Test
        fun givenAValidForm_whenSubmitting_thenCallsTheRepositoryAndPopsToTheRoot() = runTest {
            val repository = UserRepositoryMock()
            val viewModel = ChangePasswordViewModel(repository, navigator)
            viewModel.fill()

            viewModel.submit()

            assertEquals(listOf<Call>(Call.ChangePassword("old-secret1", "new-secret1")), repository.calls)
            assertEquals(1, navigator.popToRootCount)
            assertEquals(0, navigator.popCount)
            assertFalse(viewModel.state.value.isSubmitting)
        }

        @Test
        fun givenIncorrectPassword_whenSubmitting_thenSetsTheFieldErrorAndStays() = runTest {
            val repository = UserRepositoryMock(actionError = AuthError.IncorrectPassword)
            val viewModel = ChangePasswordViewModel(repository, navigator)
            viewModel.fill()

            viewModel.submit()

            assertTrue(viewModel.state.value.isCurrentPasswordIncorrect)
            assertNull(viewModel.state.value.error)
            assertEquals(0, navigator.popCount)
        }

        @Test
        fun givenIncorrectPassword_whenEditingTheCurrentPassword_thenTheFieldErrorGoesAway() = runTest {
            val viewModel = ChangePasswordViewModel(UserRepositoryMock(actionError = AuthError.IncorrectPassword), navigator)
            viewModel.fill()
            viewModel.submit()

            viewModel.onCurrentPasswordChange("other-secret1")

            assertFalse(viewModel.state.value.isCurrentPasswordIncorrect)
        }

        @Test
        fun givenTooManyAttempts_whenSubmitting_thenSetsTheBanner() = runTest {
            val viewModel = ChangePasswordViewModel(UserRepositoryMock(actionError = AuthError.TooManyAttempts), navigator)
            viewModel.fill()

            viewModel.submit()

            assertEquals(AuthError.TooManyAttempts, viewModel.state.value.error)
            assertEquals(0, navigator.popCount)
        }

        @Test
        fun givenTransportError_whenSubmitting_thenSetsTheGenericBannerAndKeepsTheForm() = runTest {
            val viewModel = ChangePasswordViewModel(UserRepositoryMock(actionError = AuthError.Transport), navigator)
            viewModel.fill()

            viewModel.submit()

            assertEquals(AuthError.Transport, viewModel.state.value.error)
            assertEquals("new-secret1", viewModel.state.value.newPassword)
        }

        @Test
        fun givenTheSessionEnded_whenSubmitting_thenShowsNoBannerBecauseTheRootSwaps() = runTest {
            for (error in listOf(AuthError.SessionExpired, AuthError.SignedOut)) {
                val viewModel = ChangePasswordViewModel(UserRepositoryMock(actionError = error), navigator)
                viewModel.fill()

                viewModel.submit()

                assertNull("$error", viewModel.state.value.error)
            }
        }

        @Test
        fun givenTheCallInFlight_thenIsSubmittingAndASecondSubmitDoesNothing() = runTest {
            val repository = UserRepositoryMock().apply { gate = CompletableDeferred() }
            val viewModel = ChangePasswordViewModel(repository, navigator)
            viewModel.fill()

            viewModel.submit()
            viewModel.submit()

            assertTrue(viewModel.state.value.isSubmitting)
            assertFalse(viewModel.state.value.canSubmit)
            assertEquals(1, repository.calls.size)
            repository.gate!!.complete(Unit)
        }
    }

    class Cancel {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenAFilledForm_whenCancelling_thenPopsWithNoCall() = runTest {
            val repository = UserRepositoryMock()
            val navigator = NavigatorMock<AppRoute>()
            val viewModel = ChangePasswordViewModel(repository, navigator)
            viewModel.fill()

            viewModel.back()

            assertEquals(1, navigator.popCount)
            assertTrue(repository.calls.isEmpty())
        }
    }

    class Printing {
        @Test
        fun givenTypedPasswords_whenPrintingTheState_thenAllAreRedacted() {
            val text = ChangePasswordUiState(currentPassword = "old-secret1", newPassword = "new-secret1", confirmation = "conf-secret1").toString()

            assertFalse(text.contains("old-secret1"))
            assertFalse(text.contains("new-secret1"))
            assertFalse(text.contains("conf-secret1"))
        }
    }
}
