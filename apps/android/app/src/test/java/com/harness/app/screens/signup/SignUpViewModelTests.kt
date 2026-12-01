package com.harness.app.screens.signup

import com.harness.app.app.auth.AuthRoute
import com.harness.app.core.model.AuthError
import com.harness.app.mock.app.NavigatorMock
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.AuthRepositoryMock
import com.harness.app.mock.repository.AuthRepositoryMock.Call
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

private fun SignUpViewModel.fill(email: String, password: String, confirmation: String = password) {
    onEmailChange(email)
    onPasswordChange(password)
    onConfirmationChange(confirmation)
}

@RunWith(Enclosed::class)
class SignUpViewModelTests {

    class Validation {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val repository = AuthRepositoryMock()
        private val viewModel = SignUpViewModel(repository, NavigatorMock())

        @Test
        fun givenDifferentPasswords_whenSubmitting_thenShowsMismatchAndSendsNothing() = runTest {
            viewModel.fill("ada@example.com", "secret123", "secret124")

            viewModel.submit()

            assertEquals(SignUpError.PasswordsDiffer, viewModel.state.value.confirmationError)
            assertTrue(repository.calls.isEmpty())
        }

        @Test
        fun givenMalformedEmails_whenSubmitting_thenShowsTheEmailErrorAndSendsNothing() = runTest {
            for (email in listOf("", "ada", "ada@", "@example.com", "ada@example", "a da@example.com")) {
                viewModel.fill(email, "secret123")

                viewModel.submit()

                assertEquals(email, SignUpError.InvalidEmail, viewModel.state.value.emailError)
            }
            assertTrue(repository.calls.isEmpty())
        }

        @Test
        fun givenPasswordsOutsideTheRule_whenSubmitting_thenShowsThePasswordErrorAndSendsNothing() = runTest {
            for (password in listOf("", "short12", "a".repeat(129))) {
                viewModel.fill("ada@example.com", password)

                viewModel.submit()

                assertEquals(SignUpError.InvalidPassword, viewModel.state.value.passwordError)
            }
            assertTrue(repository.calls.isEmpty())
        }

        @Test
        fun givenPasswordsAtTheBounds_whenSubmitting_thenSignsUp() = runTest {
            for (password in listOf("12345678", "a".repeat(128))) {
                viewModel.fill("ada@example.com", password)

                viewModel.submit()
            }

            assertEquals(2, repository.calls.size)
        }

        @Test
        fun givenPreviousFieldErrors_whenSubmittingValidInput_thenClearsThem() = runTest {
            viewModel.fill("ada", "short", "other")
            viewModel.submit()
            viewModel.fill("ada@example.com", "secret123")

            viewModel.submit()

            val state = viewModel.state.value
            assertNull(state.emailError)
            assertNull(state.passwordError)
            assertNull(state.confirmationError)
        }
    }

    class Submit {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenValidInput_whenSubmitting_thenSignsUpWithTheTrimmedLowerCasedEmail() = runTest {
            val repository = AuthRepositoryMock()
            val viewModel = SignUpViewModel(repository, NavigatorMock())
            viewModel.fill(" Ada@Example.com ", "secret123")

            viewModel.submit()

            assertEquals(listOf(Call.SignUp("ada@example.com", "secret123")), repository.calls)
        }

        @Test
        fun givenEachRepositoryError_whenSubmitting_thenShowsTheMatchingMessageAndKeepsTheInput() = runTest {
            val expectations = mapOf(
                AuthError.EmailTaken to SignUpError.EmailTaken,
                AuthError.TooManyAttempts to SignUpError.TooManyAttempts,
                AuthError.Transport to SignUpError.Unexpected,
                AuthError.InvalidInput to SignUpError.InvalidInput,
                AuthError.Unexpected to SignUpError.Unexpected,
            )
            for ((error, expected) in expectations) {
                val viewModel = SignUpViewModel(AuthRepositoryMock(Result.failure(error)), NavigatorMock())
                viewModel.fill("ada@example.com", "secret123")

                viewModel.submit()

                val state = viewModel.state.value
                assertEquals("$error", expected, state.message)
                assertEquals("ada@example.com", state.email)
                assertEquals("secret123", state.password)
                assertFalse(state.isSending)
            }
        }

        @Test
        fun givenRequestInFlight_thenIsSendingAndCannotSubmitAgain() = runTest {
            val repository = AuthRepositoryMock().apply { gate = CompletableDeferred() }
            val viewModel = SignUpViewModel(repository, NavigatorMock())
            viewModel.fill("ada@example.com", "secret123")

            viewModel.submit()
            viewModel.submit()

            assertTrue(viewModel.state.value.isSending)
            assertFalse(viewModel.state.value.canSubmit)
            assertEquals(1, repository.calls.size)
            repository.gate!!.complete(Unit)
        }
    }

    class Navigation {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun whenShowingLogIn_thenPopsBackToLogIn() = runTest {
            val navigator = NavigatorMock<AuthRoute>()

            SignUpViewModel(AuthRepositoryMock(), navigator).showLogIn()

            assertEquals(1, navigator.popCount)
        }
    }

    class Printing {
        @Test
        fun givenTypedPasswords_whenPrintingTheState_thenNeitherIsPrinted() {
            val state = SignUpUiState(email = "ada@example.com", password = "hunter2-first", confirmation = "hunter2-again")

            assertFalse(state.toString().contains("hunter2-first"))
            assertFalse(state.toString().contains("hunter2-again"))
            assertTrue(state.toString().contains("ada@example.com"))
        }
    }
}
