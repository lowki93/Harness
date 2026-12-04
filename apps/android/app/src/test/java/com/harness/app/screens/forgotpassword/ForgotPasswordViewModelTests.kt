package com.harness.app.screens.forgotpassword

import com.harness.app.app.auth.AuthRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.CredentialsError
import com.harness.app.mock.app.NavigatorMock
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.AuthRepositoryMock
import com.harness.app.mock.repository.AuthRepositoryMock.Call
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(Enclosed::class)
class ForgotPasswordViewModelTests {

    class Prefill {
        @Test
        fun givenAnEmailHandedOverFromLogIn_whenCreated_thenTheFieldIsPrefilled() {
            val repository = AuthRepositoryMock(resetEmailSuggestion = "ada@example.com")

            assertEquals("ada@example.com", ForgotPasswordViewModel(repository, NavigatorMock()).state.value.email)
        }

        @Test
        fun givenNoEmailHandedOver_whenCreated_thenTheFieldIsEmptyAndSendIsDisabled() {
            val state = ForgotPasswordViewModel(AuthRepositoryMock(), NavigatorMock()).state.value

            assertEquals("", state.email)
            assertFalse(state.canSubmit)
        }

        @Test
        fun givenAValidPrefilledEmail_thenSendIsEnabled() {
            val repository = AuthRepositoryMock(resetEmailSuggestion = "ada@example.com")

            assertTrue(ForgotPasswordViewModel(repository, NavigatorMock()).state.value.canSubmit)
        }
    }

    class Typing {
        private val viewModel = ForgotPasswordViewModel(AuthRepositoryMock(), NavigatorMock())

        @Test
        fun givenAnInvalidEmail_thenCannotSubmit() {
            for (email in listOf("", " ", "ada", "ada@", "ada@example")) {
                viewModel.onEmailChange(email)

                assertFalse(email, viewModel.state.value.canSubmit)
            }
        }

        @Test
        fun givenAValidEmailWithSpacesAndCapitals_thenCanSubmit() {
            viewModel.onEmailChange("  Ada@Example.com ")

            assertTrue(viewModel.state.value.canSubmit)
        }

        @Test
        fun givenAnInvalidEmailEdited_whenTheFieldLosesFocus_thenShowsTheFieldError() {
            viewModel.onEmailChange("ada@")
            assertNull(viewModel.state.value.emailError)

            viewModel.onEmailBlur()

            assertEquals(CredentialsError.InvalidEmail, viewModel.state.value.emailError)
        }

        @Test
        fun givenAnEmptyEmailEdited_whenTheFieldLosesFocus_thenShowsTheMissingEmailError() {
            viewModel.onEmailChange("a")
            viewModel.onEmailChange("")

            viewModel.onEmailBlur()

            assertEquals(CredentialsError.MissingEmail, viewModel.state.value.emailError)
        }

        @Test
        fun givenAnUntouchedField_whenItLosesFocus_thenShowsNoError() {
            viewModel.onEmailBlur()

            assertNull(viewModel.state.value.emailError)
        }

        @Test
        fun givenAShownError_whenTheEmailBecomesValid_thenTheErrorGoesAway() {
            viewModel.onEmailChange("ada@")
            viewModel.onEmailBlur()

            viewModel.onEmailChange("ada@example.com")

            assertNull(viewModel.state.value.emailError)
        }
    }

    class Submit {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenAValidEmail_whenSending_thenRequestsTheCodeAndReplacesTheScreenWithChooseANewPassword() = runTest {
            val repository = AuthRepositoryMock()
            val navigator = NavigatorMock<AuthRoute>()
            val viewModel = ForgotPasswordViewModel(repository, navigator)
            viewModel.onEmailChange("  Ada@Example.com ")

            viewModel.submit()

            assertEquals(listOf<Call>(Call.RequestPasswordReset("ada@example.com")), repository.calls)
            assertEquals(1, navigator.popCount)
            assertEquals(listOf(AuthRoute.ResetPassword), navigator.pushes)
            assertFalse(viewModel.state.value.isSending)
        }

        @Test
        fun givenAnInvalidEmail_whenSending_thenSendsNothing() = runTest {
            val repository = AuthRepositoryMock()
            val navigator = NavigatorMock<AuthRoute>()
            val viewModel = ForgotPasswordViewModel(repository, navigator)
            viewModel.onEmailChange("ada@")

            viewModel.submit()

            assertTrue(repository.calls.isEmpty())
            assertTrue(navigator.pushes.isEmpty())
        }

        @Test
        fun givenTheRequestInFlight_thenIsSendingAndCannotSendTwice() = runTest {
            val repository = AuthRepositoryMock().apply { gate = CompletableDeferred() }
            val viewModel = ForgotPasswordViewModel(repository, NavigatorMock())
            viewModel.onEmailChange("ada@example.com")

            viewModel.submit()
            viewModel.submit()

            assertTrue(viewModel.state.value.isSending)
            assertFalse(viewModel.state.value.canSubmit)
            assertEquals(1, repository.calls.size)
            repository.gate!!.complete(Unit)
        }

        @Test
        fun givenAFailure_whenSending_thenShowsTheBannerAndStaysOnTheScreen() = runTest {
            for (error in listOf(AuthError.TooManyAttempts, AuthError.Transport, AuthError.Unexpected)) {
                val navigator = NavigatorMock<AuthRoute>()
                val viewModel = ForgotPasswordViewModel(AuthRepositoryMock(requestResult = Result.failure(error)), navigator)
                viewModel.onEmailChange("ada@example.com")

                viewModel.submit()

                assertEquals(error, viewModel.state.value.error)
                assertTrue(navigator.pushes.isEmpty())
                assertEquals(0, navigator.popCount)
            }
        }

        @Test
        fun givenAnEarlierError_whenSendingAgain_thenClearsItWhileSending() = runTest {
            val repository = AuthRepositoryMock(requestResult = Result.failure(AuthError.TooManyAttempts))
                .apply { gate = CompletableDeferred() }
            val viewModel = ForgotPasswordViewModel(repository, NavigatorMock())
            viewModel.onEmailChange("ada@example.com")
            viewModel.submit()
            repository.gate!!.complete(Unit)
            assertEquals(AuthError.TooManyAttempts, viewModel.state.value.error)
            repository.gate = CompletableDeferred()

            viewModel.submit()

            assertNull(viewModel.state.value.error)
            repository.gate!!.complete(Unit)
        }
    }

    class Navigation {
        @Test
        fun whenGoingBackToLogIn_thenDropsThePendingResetAndPops() {
            val repository = AuthRepositoryMock()
            val navigator = NavigatorMock<AuthRoute>()

            ForgotPasswordViewModel(repository, navigator).backToLogIn()

            assertEquals(listOf<Call>(Call.DropPasswordReset), repository.calls)
            assertEquals(1, navigator.popCount)
        }
    }
}
