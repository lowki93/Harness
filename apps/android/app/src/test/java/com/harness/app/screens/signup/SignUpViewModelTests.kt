package com.harness.app.screens.signup

import com.harness.app.app.auth.AuthRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.AuthOutcome
import com.harness.app.core.model.CredentialsError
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

            assertEquals(CredentialsError.PasswordsDiffer, viewModel.state.value.confirmationError)
            assertTrue(repository.calls.isEmpty())
        }

        @Test
        fun givenMalformedEmails_whenSubmitting_thenShowsTheEmailErrorAndSendsNothing() = runTest {
            for (email in listOf("", "ada", "ada@", "@example.com", "ada@example", "a da@example.com")) {
                viewModel.fill(email, "secret123")

                viewModel.submit()

                assertEquals(email, CredentialsError.InvalidEmail, viewModel.state.value.emailError)
            }
            assertTrue(repository.calls.isEmpty())
        }

        @Test
        fun givenPasswordsOutsideTheRule_whenSubmitting_thenShowsThePasswordErrorAndSendsNothing() = runTest {
            for (password in listOf("", "short12", "a".repeat(129))) {
                viewModel.fill("ada@example.com", password)

                viewModel.submit()

                assertEquals(CredentialsError.InvalidPassword, viewModel.state.value.passwordError)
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

    class CanSubmit {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val viewModel = SignUpViewModel(AuthRepositoryMock(), NavigatorMock())

        @Test
        fun givenNothingTyped_thenCannotSubmit() = runTest {
            assertFalse(viewModel.state.value.canSubmit)
        }

        @Test
        fun givenEachRuleBroken_thenCannotSubmit() = runTest {
            val inputs = listOf(
                Triple("ada", "secret123", "secret123"),
                Triple("ada@example.com", "short12", "short12"),
                Triple("ada@example.com", "a".repeat(129), "a".repeat(129)),
                Triple("ada@example.com", "secret123", "secret124"),
            )
            for ((email, password, confirmation) in inputs) {
                viewModel.fill(email, password, confirmation)

                assertFalse("$email/$password/$confirmation", viewModel.state.value.canSubmit)
            }
        }

        @Test
        fun givenAllRulesMetWithoutAnyBlur_thenCanSubmit() = runTest {
            viewModel.fill("ada@example.com", "12345678")

            assertTrue(viewModel.state.value.canSubmit)
        }
    }

    class Blur {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val viewModel = SignUpViewModel(AuthRepositoryMock(), NavigatorMock())

        @Test
        fun givenEditedInvalidFields_whenEachLosesFocus_thenShowsItsError() = runTest {
            viewModel.fill("ada", "short", "other")

            viewModel.onFieldBlur(SignUpViewModel.Field.Email)
            viewModel.onFieldBlur(SignUpViewModel.Field.Password)
            viewModel.onFieldBlur(SignUpViewModel.Field.Confirmation)

            assertEquals(CredentialsError.InvalidEmail, viewModel.state.value.emailError)
            assertEquals(CredentialsError.InvalidPassword, viewModel.state.value.passwordError)
            assertEquals(CredentialsError.PasswordsDiffer, viewModel.state.value.confirmationError)
        }

        @Test
        fun givenUntouchedFields_whenTheyLoseFocus_thenShowNoError() = runTest {
            viewModel.onEmailChange("ada")

            viewModel.onFieldBlur(SignUpViewModel.Field.Email)
            viewModel.onFieldBlur(SignUpViewModel.Field.Password)
            viewModel.onFieldBlur(SignUpViewModel.Field.Confirmation)

            assertEquals(CredentialsError.InvalidEmail, viewModel.state.value.emailError)
            assertNull(viewModel.state.value.passwordError)
            assertNull(viewModel.state.value.confirmationError)
        }

        @Test
        fun givenShownError_whenValueBecomesValid_thenClearsItAtOnce() = runTest {
            viewModel.onEmailChange("ada")
            viewModel.onFieldBlur(SignUpViewModel.Field.Email)

            viewModel.onEmailChange("ada@example.com")

            assertNull(viewModel.state.value.emailError)
        }

        @Test
        fun givenNoShownError_whenValueBecomesInvalid_thenShowsNoneWhileTyping() = runTest {
            viewModel.onEmailChange("ada@example.com")

            viewModel.onEmailChange("ada")

            assertNull(viewModel.state.value.emailError)
        }

        @Test
        fun givenShownMismatch_whenConfirmationBecomesEqual_thenClearsIt() = runTest {
            viewModel.fill("ada@example.com", "secret123", "other")
            viewModel.onFieldBlur(SignUpViewModel.Field.Confirmation)

            viewModel.onConfirmationChange("secret123")

            assertNull(viewModel.state.value.confirmationError)
        }

        @Test
        fun givenEditedConfirmation_whenPasswordChangesAndLosesFocus_thenRefreshesTheMismatch() = runTest {
            viewModel.fill("ada@example.com", "secret123")

            viewModel.onPasswordChange("secret124")
            viewModel.onFieldBlur(SignUpViewModel.Field.Password)

            assertEquals(CredentialsError.PasswordsDiffer, viewModel.state.value.confirmationError)
        }

        @Test
        fun givenShownMismatch_whenPasswordChangesToMatchAndLosesFocus_thenRemovesIt() = runTest {
            viewModel.fill("ada@example.com", "secret123", "secret124")
            viewModel.onFieldBlur(SignUpViewModel.Field.Confirmation)
            assertEquals(CredentialsError.PasswordsDiffer, viewModel.state.value.confirmationError)

            viewModel.onPasswordChange("secret124")
            viewModel.onFieldBlur(SignUpViewModel.Field.Password)

            assertNull(viewModel.state.value.confirmationError)
        }

        @Test
        fun givenUneditedConfirmation_whenPasswordLosesFocus_thenShowsNoMismatch() = runTest {
            viewModel.onPasswordChange("secret123")

            viewModel.onFieldBlur(SignUpViewModel.Field.Password)

            assertNull(viewModel.state.value.confirmationError)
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
        fun givenEachRepositoryError_whenSubmitting_thenExposesItAsTheErrorAndKeepsTheInput() = runTest {
            val errors = listOf(
                AuthError.EmailTaken,
                AuthError.TooManyAttempts,
                AuthError.Transport,
                AuthError.InvalidInput,
                AuthError.Unexpected,
            )
            for (error in errors) {
                val viewModel = SignUpViewModel(AuthRepositoryMock(Result.failure(error)), NavigatorMock())
                viewModel.fill("ada@example.com", "secret123")

                viewModel.submit()

                val state = viewModel.state.value
                assertEquals(error, state.error)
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

    class Verification {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenVerificationRequired_whenSubmitting_thenReplacesSignUpWithCheckEmail() = runTest {
            val navigator = NavigatorMock<AuthRoute>()
            val repository = AuthRepositoryMock(outcome = AuthOutcome.VerificationRequired("ada@example.com"))
            val viewModel = SignUpViewModel(repository, navigator)
            viewModel.fill("ada@example.com", "secret123")

            viewModel.submit()

            // Sign up leaves the stack first, so going back from the code screen lands on Log in (AC19).
            assertEquals(listOf(AuthRoute.CheckEmail), navigator.pushes)
            assertEquals(1, navigator.popCount)
            assertFalse(viewModel.state.value.isSending)
        }

        @Test
        fun givenEmailTaken_whenSubmitting_thenStaysOnSignUpWithTheError() = runTest {
            val navigator = NavigatorMock<AuthRoute>()
            val viewModel = SignUpViewModel(AuthRepositoryMock(Result.failure(AuthError.EmailTaken)), navigator)
            viewModel.fill("ada@example.com", "secret123")

            viewModel.submit()

            assertEquals(AuthError.EmailTaken, viewModel.state.value.error)
            assertTrue(navigator.pushes.isEmpty())
            assertEquals(0, navigator.popCount)
        }

        @Test
        fun givenSignedIn_whenSubmitting_thenDoesNotNavigate() = runTest {
            val navigator = NavigatorMock<AuthRoute>()
            val viewModel = SignUpViewModel(AuthRepositoryMock(), navigator)
            viewModel.fill("ada@example.com", "secret123")

            viewModel.submit()

            assertTrue(navigator.pushes.isEmpty())
            assertEquals(0, navigator.popCount)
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
