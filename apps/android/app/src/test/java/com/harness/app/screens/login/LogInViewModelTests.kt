package com.harness.app.screens.login

import com.harness.app.app.auth.AuthRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.SignOutReason
import com.harness.app.mock.app.RouterMock
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.AuthRepositoryMock
import com.harness.app.mock.repository.AuthRepositoryMock.Call
import com.harness.app.mock.repository.UserRepositoryMock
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

private fun LogInViewModel.fill(email: String, password: String) {
    onEmailChange(email)
    onPasswordChange(password)
}

@RunWith(Enclosed::class)
class LogInViewModelTests {

    class SignOutReasonMessage {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenSessionExpiredReason_whenCreated_thenShowsTheExpiredMessage() = runTest {
            val viewModel = LogInViewModel(
                AuthRepositoryMock(),
                UserRepositoryMock(signOutReason = SignOutReason.SessionExpired),
                RouterMock(),
            )

            assertEquals(LogInError.SessionExpired, viewModel.state.value.error)
        }

        @Test
        fun givenNoReason_whenCreated_thenShowsNoMessage() = runTest {
            val viewModel = LogInViewModel(AuthRepositoryMock(), UserRepositoryMock(), RouterMock())

            assertNull(viewModel.state.value.error)
        }
    }

    class Submit {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val authRepository = AuthRepositoryMock()
        // Lazy: the view model starts work in init, which must run after the rule sets the main dispatcher.
        private val viewModel by lazy { LogInViewModel(authRepository, UserRepositoryMock(), RouterMock()) }

        @Test
        fun givenCredentials_whenSubmitting_thenLogsInWithTheLowerCasedTrimmedEmail() = runTest {
            viewModel.fill("  Ada@Example.COM ", "secret123")

            viewModel.submit()

            assertEquals(listOf(Call.LogIn("ada@example.com", "secret123")), authRepository.calls)
        }

        @Test
        fun givenPasswordBelowTheSignUpMinimum_whenSubmitting_thenStillLogsIn() = runTest {
            viewModel.fill("ada@example.com", "x")

            viewModel.submit()

            assertEquals(listOf(Call.LogIn("ada@example.com", "x")), authRepository.calls)
        }

        @Test
        fun givenVeryLongPassword_whenSubmitting_thenSendsItWithoutAnyClientRule() = runTest {
            val password = "p".repeat(500)
            viewModel.fill("ada@example.com", password)

            viewModel.submit()

            assertEquals(listOf(Call.LogIn("ada@example.com", password)), authRepository.calls)
        }

        @Test
        fun givenEmptyFields_whenSubmitting_thenAsksForBothAndSendsNothing() = runTest {
            for ((email, password) in listOf("" to "", "ada@example.com" to "", "" to "secret123", "   " to "secret123")) {
                viewModel.fill(email, password)

                viewModel.submit()

                assertEquals(LogInError.MissingInput, viewModel.state.value.error)
            }
            assertTrue(authRepository.calls.isEmpty())
        }

        @Test
        fun givenMalformedEmail_whenSubmitting_thenAnswersIncorrectCredentialsWithoutARequest() = runTest {
            for (email in listOf("ada", "x@y.z", "ada..b@example.com", "é@example.com")) {
                viewModel.fill(email, "secret123")

                viewModel.submit()

                assertEquals(LogInError.IncorrectCredentials, viewModel.state.value.error)
            }
            assertTrue(authRepository.calls.isEmpty())
        }

        @Test
        fun givenSuccess_whenSubmitting_thenClearsThePreviousMessageAndStopsSending() = runTest {
            viewModel.fill("", "")
            viewModel.submit()
            viewModel.fill("ada@example.com", "secret123")

            viewModel.submit()

            assertNull(viewModel.state.value.error)
            assertFalse(viewModel.state.value.isSending)
        }
    }

    class Failures {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenEachRepositoryError_whenSubmitting_thenShowsTheMatchingErrorAndKeepsTheInput() = runTest {
            val expectations = mapOf(
                AuthError.InvalidCredentials to LogInError.IncorrectCredentials,
                AuthError.TooManyAttempts to LogInError.TooManyAttempts,
                AuthError.InvalidInput to LogInError.MissingInput,
                AuthError.Transport to LogInError.Unexpected,
                AuthError.Unexpected to LogInError.Unexpected,
            )
            for ((error, expected) in expectations) {
                val viewModel = LogInViewModel(AuthRepositoryMock(Result.failure(error)), UserRepositoryMock(), RouterMock())
                viewModel.fill("ada@example.com", "secret123")

                viewModel.submit()

                val state = viewModel.state.value
                assertEquals("$error", expected, state.error)
                assertEquals("ada@example.com", state.email)
                assertEquals("secret123", state.password)
                assertFalse(state.isSending)
            }
        }
    }

    class InFlight {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val authRepository = AuthRepositoryMock().apply { gate = CompletableDeferred() }
        // Lazy: the view model starts work in init, which must run after the rule sets the main dispatcher.
        private val viewModel by lazy { LogInViewModel(authRepository, UserRepositoryMock(), RouterMock()) }

        @Test
        fun givenRequestInFlight_thenIsSendingAndCannotSubmit() = runTest {
            viewModel.fill("ada@example.com", "secret123")

            viewModel.submit()

            assertTrue(viewModel.state.value.isSending)
            assertFalse(viewModel.state.value.canSubmit)
            authRepository.gate!!.complete(Unit)
        }

        @Test
        fun givenRequestInFlight_whenSubmittingAgain_thenSendsOnlyOneRequest() = runTest {
            viewModel.fill("ada@example.com", "secret123")

            viewModel.submit()
            viewModel.submit()

            assertEquals(1, authRepository.calls.size)
            authRepository.gate!!.complete(Unit)
        }
    }

    class Navigation {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun whenShowingSignUp_thenPushesTheSignUpRoute() = runTest {
            val router = RouterMock<AuthRoute>()

            LogInViewModel(AuthRepositoryMock(), UserRepositoryMock(), router).showSignUp()

            assertEquals(listOf(AuthRoute.SignUp), router.pushes)
        }

        @Test
        fun givenSuccess_whenSubmitting_thenDoesNotNavigate() = runTest {
            val router = RouterMock<AuthRoute>()
            val viewModel = LogInViewModel(AuthRepositoryMock(), UserRepositoryMock(), router)
            viewModel.fill("ada@example.com", "secret123")

            viewModel.submit()

            assertTrue(router.pushes.isEmpty())
            assertEquals(0, router.popCount)
        }
    }

    class Printing {
        @Test
        fun givenTypedPassword_whenPrintingTheState_thenThePasswordIsRedacted() {
            val state = LogInUiState(email = "ada@example.com", password = "hunter2-secret")

            assertFalse(state.toString().contains("hunter2-secret"))
            assertTrue(state.toString().contains("ada@example.com"))
        }
    }
}
