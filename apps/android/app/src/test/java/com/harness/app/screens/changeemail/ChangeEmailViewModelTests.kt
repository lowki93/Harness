package com.harness.app.screens.changeemail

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

private fun ChangeEmailViewModel.fill(email: String = "New@Example.com", password: String = "old-secret1") {
    onEmailChange(email)
    onPasswordChange(password)
}

@RunWith(Enclosed::class)
class ChangeEmailViewModelTests {

    class Validation {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val repository = UserRepositoryMock()
        private val viewModel by lazy { ChangeEmailViewModel(repository, NavigatorMock()) }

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
        fun givenAnInvalidEmail_whenLeavingTheField_thenShowsInvalidEmailAndCannotSubmit() {
            viewModel.fill(email = "nope")

            viewModel.onFieldBlur(ChangeEmailViewModel.Field.Email)

            assertEquals(CredentialsError.InvalidEmail, viewModel.state.value.emailError)
            assertFalse(viewModel.state.value.canSubmit)
        }

        @Test
        fun givenAShownEmailError_whenTheEmailBecomesValid_thenTheErrorGoesAway() {
            viewModel.fill(email = "nope")
            viewModel.onFieldBlur(ChangeEmailViewModel.Field.Email)

            viewModel.onEmailChange("a@b.co")

            assertNull(viewModel.state.value.emailError)
        }

        @Test
        fun givenAnEmptyPassword_whenLeavingTheField_thenShowsMissingPassword() {
            viewModel.onPasswordChange("x")
            viewModel.onPasswordChange("")

            viewModel.onFieldBlur(ChangeEmailViewModel.Field.Password)

            assertEquals(CredentialsError.MissingPassword, viewModel.state.value.passwordError)
        }

        @Test
        fun givenAnInvalidForm_whenSubmitting_thenShowsEveryErrorAndMakesNoCall() = runTest {
            viewModel.submit()

            assertEquals(CredentialsError.InvalidEmail, viewModel.state.value.emailError)
            assertEquals(CredentialsError.MissingPassword, viewModel.state.value.passwordError)
            assertTrue(repository.calls.isEmpty())
        }
    }

    class Submit {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val navigator = NavigatorMock<AppRoute>()

        @Test
        fun givenAValidForm_whenSubmitting_thenSendsTheNormalisedEmailAndReplacesTheFormWithConfirmEmail() = runTest {
            val repository = UserRepositoryMock()
            val viewModel = ChangeEmailViewModel(repository, navigator)
            viewModel.fill()

            viewModel.submit()

            assertEquals(listOf<Call>(Call.RequestEmailChange("new@example.com", "old-secret1")), repository.calls)
            assertEquals(listOf(AppRoute.ConfirmEmail), navigator.pushes)
            assertEquals(1, navigator.popCount)
            assertFalse(viewModel.state.value.isSubmitting)
        }

        @Test
        fun givenEmailUnchangedOrTaken_whenSubmitting_thenSetsTheEmailFieldError() = runTest {
            for (error in listOf(AuthError.EmailUnchanged, AuthError.EmailTaken)) {
                val viewModel = ChangeEmailViewModel(UserRepositoryMock(actionError = error), navigator)
                viewModel.fill()

                viewModel.submit()

                assertEquals(error, viewModel.state.value.emailServerError)
                assertNull(viewModel.state.value.error)
            }
            assertTrue(navigator.pushes.isEmpty())
        }

        @Test
        fun givenAServerEmailError_whenEditingTheEmail_thenTheErrorGoesAway() = runTest {
            val viewModel = ChangeEmailViewModel(UserRepositoryMock(actionError = AuthError.EmailTaken), navigator)
            viewModel.fill()
            viewModel.submit()

            viewModel.onEmailChange("other@example.com")

            assertNull(viewModel.state.value.emailServerError)
        }

        @Test
        fun givenIncorrectPassword_whenSubmitting_thenSetsThePasswordFieldErrorUntilEdited() = runTest {
            val viewModel = ChangeEmailViewModel(UserRepositoryMock(actionError = AuthError.IncorrectPassword), navigator)
            viewModel.fill()

            viewModel.submit()
            assertTrue(viewModel.state.value.isPasswordIncorrect)

            viewModel.onPasswordChange("other-secret1")
            assertFalse(viewModel.state.value.isPasswordIncorrect)
        }

        @Test
        fun givenTooManyAttemptsOrTransportError_whenSubmitting_thenSetsTheBanner() = runTest {
            for (error in listOf(AuthError.TooManyAttempts, AuthError.Transport)) {
                val viewModel = ChangeEmailViewModel(UserRepositoryMock(actionError = error), navigator)
                viewModel.fill()

                viewModel.submit()

                assertEquals(error, viewModel.state.value.error)
            }
            assertTrue(navigator.pushes.isEmpty())
        }

        @Test
        fun givenTheCallInFlight_thenIsSubmittingAndASecondSubmitDoesNothing() = runTest {
            val repository = UserRepositoryMock().apply { gate = CompletableDeferred() }
            val viewModel = ChangeEmailViewModel(repository, navigator)
            viewModel.fill()

            viewModel.submit()
            viewModel.submit()

            assertTrue(viewModel.state.value.isSubmitting)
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
            val viewModel = ChangeEmailViewModel(repository, navigator)
            viewModel.fill()

            viewModel.cancel()

            assertEquals(1, navigator.popCount)
            assertTrue(repository.calls.isEmpty())
        }
    }

    class Printing {
        @Test
        fun givenATypedPassword_whenPrintingTheState_thenItIsRedacted() {
            val text = ChangeEmailUiState(email = "new@example.com", password = "old-secret1").toString()

            assertFalse(text.contains("old-secret1"))
            assertTrue(text.contains("new@example.com"))
        }
    }
}
