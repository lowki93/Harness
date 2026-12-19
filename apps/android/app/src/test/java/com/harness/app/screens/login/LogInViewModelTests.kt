package com.harness.app.screens.login

import com.harness.app.app.auth.AuthLink
import com.harness.app.app.main.AppLink
import com.harness.app.app.auth.AuthRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.AuthOutcome
import com.harness.app.core.model.CredentialsError
import com.harness.app.core.model.PendingVerification
import com.harness.app.core.model.SignOutReason
import com.harness.app.mock.app.NavigatorMock
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.AuthRepositoryMock
import com.harness.app.mock.repository.AuthRepositoryMock.Call
import com.harness.app.mock.repository.UserRepositoryMock
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.withTimeoutOrNull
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
                NavigatorMock(),
            )

            assertEquals(AuthError.SessionExpired, viewModel.state.value.error)
        }

        @Test
        fun givenUserDeletedReason_whenCreated_thenShowsTheDeletedNoticeAndNoError() = runTest {
            val viewModel = LogInViewModel(
                AuthRepositoryMock(),
                UserRepositoryMock(signOutReason = SignOutReason.UserDeleted),
                NavigatorMock(),
            )

            assertEquals(SignOutReason.UserDeleted, viewModel.state.value.notice)
            assertNull(viewModel.state.value.error)
        }

        @Test
        fun givenSessionExpiredReason_whenCreated_thenShowsNoNotice() = runTest {
            val viewModel = LogInViewModel(
                AuthRepositoryMock(),
                UserRepositoryMock(signOutReason = SignOutReason.SessionExpired),
                NavigatorMock(),
            )

            assertNull(viewModel.state.value.notice)
        }

        @Test
        fun givenNoReason_whenCreated_thenShowsNoMessage() = runTest {
            val viewModel = LogInViewModel(AuthRepositoryMock(), UserRepositoryMock(), NavigatorMock())

            assertNull(viewModel.state.value.error)
        }
    }

    class Submit {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val authRepository = AuthRepositoryMock()
        // Lazy: the view model starts work in init, which must run after the rule sets the main dispatcher.
        private val viewModel by lazy { LogInViewModel(authRepository, UserRepositoryMock(), NavigatorMock()) }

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
        fun givenEmptyFields_whenSubmitting_thenShowsEveryMissingFieldErrorAndSendsNothing() = runTest {
            val expectations = listOf(
                Triple("" to "", CredentialsError.MissingEmail, CredentialsError.MissingPassword),
                Triple("ada@example.com" to "", null, CredentialsError.MissingPassword),
                Triple("" to "secret123", CredentialsError.MissingEmail, null),
                Triple("   " to "secret123", CredentialsError.MissingEmail, null),
            )
            for ((input, emailError, passwordError) in expectations) {
                viewModel.fill(input.first, input.second)

                viewModel.submit()

                assertEquals(emailError, viewModel.state.value.emailError)
                assertEquals(passwordError, viewModel.state.value.passwordError)
                assertNull(viewModel.state.value.error)
            }
            assertTrue(authRepository.calls.isEmpty())
        }

        @Test
        fun givenMalformedEmail_whenSubmitting_thenAnswersIncorrectCredentialsWithoutARequest() = runTest {
            for (email in listOf("ada", "x@y.z", "ada..b@example.com", "é@example.com")) {
                viewModel.fill(email, "secret123")

                viewModel.submit()

                assertEquals(AuthError.InvalidCredentials, viewModel.state.value.error)
                assertNull(viewModel.state.value.emailError)
                assertNull(viewModel.state.value.passwordError)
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
            assertNull(viewModel.state.value.emailError)
            assertNull(viewModel.state.value.passwordError)
            assertFalse(viewModel.state.value.isSending)
        }
    }

    class CanSubmit {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val viewModel by lazy { LogInViewModel(AuthRepositoryMock(), UserRepositoryMock(), NavigatorMock()) }

        @Test
        fun givenNothingTyped_thenCannotSubmit() = runTest {
            assertFalse(viewModel.state.value.canSubmit)
        }

        @Test
        fun givenBlankEmailOrEmptyPassword_thenCannotSubmit() = runTest {
            for ((email, password) in listOf("" to "secret123", "   " to "secret123", "ada@example.com" to "")) {
                viewModel.fill(email, password)

                assertFalse("$email/$password", viewModel.state.value.canSubmit)
            }
        }

        @Test
        fun givenEmailAndPassword_thenCanSubmitWithoutAnyBlur() = runTest {
            viewModel.fill("ada@example.com", "x")

            assertTrue(viewModel.state.value.canSubmit)
        }

        @Test
        fun givenMalformedEmailAndPassword_thenCanSubmitAndShowsNoFieldError() = runTest {
            viewModel.fill("ada", "secret123")
            viewModel.onFieldBlur(LogInViewModel.Field.Email)

            assertTrue(viewModel.state.value.canSubmit)
            assertNull(viewModel.state.value.emailError)
        }
    }

    class Blur {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val viewModel by lazy { LogInViewModel(AuthRepositoryMock(), UserRepositoryMock(), NavigatorMock()) }

        @Test
        fun givenEditedEmptyEmail_whenEmailLosesFocus_thenShowsMissingEmail() = runTest {
            viewModel.onEmailChange("a")
            viewModel.onEmailChange("")

            viewModel.onFieldBlur(LogInViewModel.Field.Email)

            assertEquals(CredentialsError.MissingEmail, viewModel.state.value.emailError)
            assertNull(viewModel.state.value.passwordError)
        }

        @Test
        fun givenEditedEmptyPassword_whenPasswordLosesFocus_thenShowsMissingPassword() = runTest {
            viewModel.onPasswordChange("a")
            viewModel.onPasswordChange("")

            viewModel.onFieldBlur(LogInViewModel.Field.Password)

            assertEquals(CredentialsError.MissingPassword, viewModel.state.value.passwordError)
        }

        @Test
        fun givenUntouchedFields_whenTheyLoseFocus_thenShowNoError() = runTest {
            viewModel.onFieldBlur(LogInViewModel.Field.Email)
            viewModel.onFieldBlur(LogInViewModel.Field.Password)

            assertNull(viewModel.state.value.emailError)
            assertNull(viewModel.state.value.passwordError)
        }

        @Test
        fun givenShownError_whenValueBecomesValid_thenClearsItAtOnce() = runTest {
            viewModel.onEmailChange("a")
            viewModel.onEmailChange("")
            viewModel.onFieldBlur(LogInViewModel.Field.Email)

            viewModel.onEmailChange("a")

            assertNull(viewModel.state.value.emailError)
        }

        @Test
        fun givenNoShownError_whenValueBecomesInvalid_thenShowsNoneWhileTyping() = runTest {
            viewModel.onPasswordChange("a")

            viewModel.onPasswordChange("")

            assertNull(viewModel.state.value.passwordError)
        }
    }

    class Failures {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenEachRepositoryError_whenSubmitting_thenExposesItAsTheErrorAndKeepsTheInput() = runTest {
            val errors = listOf(
                AuthError.InvalidCredentials,
                AuthError.TooManyAttempts,
                AuthError.InvalidInput,
                AuthError.Transport,
                AuthError.Unexpected,
            )
            for (error in errors) {
                val viewModel = LogInViewModel(AuthRepositoryMock(Result.failure(error)), UserRepositoryMock(), NavigatorMock())
                viewModel.fill("ada@example.com", "secret123")

                viewModel.submit()

                val state = viewModel.state.value
                assertEquals(error, state.error)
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
        private val viewModel by lazy { LogInViewModel(authRepository, UserRepositoryMock(), NavigatorMock()) }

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
            val navigator = NavigatorMock<AuthRoute>()

            LogInViewModel(AuthRepositoryMock(), UserRepositoryMock(), navigator).showSignUp()

            assertEquals(listOf(AuthRoute.SignUp), navigator.pushes)
        }

        @Test
        fun givenATypedEmail_whenShowingForgotPassword_thenHandsItToTheRepositoryAndPushesTheRoute() = runTest {
            val navigator = NavigatorMock<AuthRoute>()
            val repository = AuthRepositoryMock()
            val viewModel = LogInViewModel(repository, UserRepositoryMock(), navigator)
            viewModel.onEmailChange("ada@example.com")

            viewModel.showForgotPassword()

            assertEquals(listOf<Call>(Call.SuggestResetEmail("ada@example.com")), repository.calls)
            assertEquals(listOf(AuthRoute.ForgotPassword), navigator.pushes)
        }

        @Test
        fun givenNoTypedEmail_whenShowingForgotPassword_thenHandsOverAnEmptyEmail() = runTest {
            val repository = AuthRepositoryMock()

            LogInViewModel(repository, UserRepositoryMock(), NavigatorMock()).showForgotPassword()

            assertEquals(listOf<Call>(Call.SuggestResetEmail("")), repository.calls)
        }

        @Test
        fun givenSuccess_whenSubmitting_thenDoesNotNavigate() = runTest {
            val navigator = NavigatorMock<AuthRoute>()
            val viewModel = LogInViewModel(AuthRepositoryMock(), UserRepositoryMock(), navigator)
            viewModel.fill("ada@example.com", "secret123")

            viewModel.submit()

            assertTrue(navigator.pushes.isEmpty())
            assertEquals(0, navigator.popCount)
        }
    }

    class Verification {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenVerificationRequired_whenSubmitting_thenPushesCheckEmail() = runTest {
            val navigator = NavigatorMock<AuthRoute>()
            val repository = AuthRepositoryMock(outcome = AuthOutcome.VerificationRequired("ada@example.com"))
            val viewModel = LogInViewModel(repository, UserRepositoryMock(), navigator)
            viewModel.fill("ada@example.com", "secret123")

            viewModel.submit()

            assertEquals(listOf(AuthRoute.CheckEmail), navigator.pushes)
            assertFalse(viewModel.state.value.isSending)
            assertNull(viewModel.state.value.error)
        }

        @Test
        fun givenInvalidCredentials_whenSubmitting_thenShowsTheErrorWithoutNavigating() = runTest {
            val navigator = NavigatorMock<AuthRoute>()
            val viewModel = LogInViewModel(AuthRepositoryMock(Result.failure(AuthError.InvalidCredentials)), UserRepositoryMock(), navigator)
            viewModel.fill("ada@example.com", "wrong")

            viewModel.submit()

            assertEquals(AuthError.InvalidCredentials, viewModel.state.value.error)
            assertTrue(navigator.pushes.isEmpty())
        }

        @Test
        fun givenTooManyAttempts_whenSubmitting_thenShowsTheBannerWithoutNavigating() = runTest {
            val navigator = NavigatorMock<AuthRoute>()
            val viewModel = LogInViewModel(AuthRepositoryMock(Result.failure(AuthError.TooManyAttempts)), UserRepositoryMock(), navigator)
            viewModel.fill("ada@example.com", "secret123")

            viewModel.submit()

            assertEquals(AuthError.TooManyAttempts, viewModel.state.value.error)
            assertTrue(navigator.pushes.isEmpty())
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

    class IncomingLink {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val verification = PendingVerification(email = "ada@example.com", token = "tok")
        private var auth = AuthRepositoryMock()
        private val users = UserRepositoryMock()
        private val navigator = NavigatorMock<AuthRoute>()
        private val viewModel by lazy { LogInViewModel(auth, users, navigator) }

        @Test
        fun givenALinkThatMatchedNoAuthFlow_whenItArrives_thenPopsToRootAndShowsTheLinkNotice() {
            viewModel
            auth.links.open(AuthLink.VerifyEmail("654321"))

            assertEquals(1, navigator.popToRootCount)
            assertTrue(viewModel.state.value.showsLinkNotice)
        }

        @Test
        fun givenALinkOfTheOtherFlow_whenItArrives_thenPopsToRootAndShowsTheLinkNotice() {
            viewModel
            users.links.open(AppLink.ConfirmEmail("654321"))

            assertEquals(1, navigator.popToRootCount)
            assertTrue(viewModel.state.value.showsLinkNotice)
        }

        @Test
        fun givenALinkOpenedBeforeTheScreenExisted_whenItIsCreated_thenShowsTheLinkNotice() {
            auth.links.open(AuthLink.VerifyEmail("654321"))

            assertTrue(viewModel.state.value.showsLinkNotice)
        }

        @Test
        fun givenAMatchedLinkAndNoCodeScreen_whenItArrives_thenPushesTheCodeScreenWhichKeepsTheCode() = runTest {
            auth = AuthRepositoryMock(pendingVerification = verification)
            viewModel
            auth.links.open(AuthLink.VerifyEmail("654321"))

            assertEquals(listOf(AuthRoute.CheckEmail), navigator.pushes)
            assertEquals(AuthLink.VerifyEmail("654321"), auth.links.keptLinks.first())
            assertFalse(viewModel.state.value.showsLinkNotice)
        }

        @Test
        fun givenAMatchedLinkAndItsCodeScreenShown_whenItArrives_thenKeepsTheCodeForItWithoutNavigating() = runTest {
            auth = AuthRepositoryMock(pendingVerification = verification)
            navigator.current = AuthRoute.CheckEmail
            viewModel
            auth.links.open(AuthLink.VerifyEmail("654321"))

            assertTrue(navigator.pushes.isEmpty())
            assertEquals(0, navigator.popToRootCount)
            assertEquals(AuthLink.VerifyEmail("654321"), auth.links.keptLinks.first())
        }

        @Test
        fun givenALinkOfAnotherFlowAndACodeScreenShown_whenItArrives_thenNoPopAndTheNoticeShowsOnTheCodeScreen() = runTest {
            auth = AuthRepositoryMock(pendingVerification = verification)
            navigator.current = AuthRoute.CheckEmail
            val notices = mutableListOf<Unit>()
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { auth.links.notices.collect { notices += it } }
            viewModel

            auth.links.open(AuthLink.ResetPassword("654321"))

            assertEquals(0, navigator.popToRootCount)
            assertEquals(1, notices.size)
            assertFalse(viewModel.state.value.showsLinkNotice)
            assertEquals(verification, auth.pendingVerification)
        }

        @Test
        fun givenAMalformedLinkOfNoFlowShown_whenItArrives_thenPopsToRootAndShowsTheLinkNotice() {
            viewModel
            auth.links.open(AuthLink.Malformed(AuthLink.Malformed.Flow.VerifyEmail))

            assertEquals(1, navigator.popToRootCount)
            assertTrue(viewModel.state.value.showsLinkNotice)
        }

        @Test
        fun givenAMalformedLinkOfTheFlowWhoseCodeScreenIsShown_whenItArrives_thenNothingChanges() = runTest {
            navigator.current = AuthRoute.CheckEmail
            val notices = mutableListOf<Unit>()
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { auth.links.notices.collect { notices += it } }
            viewModel

            auth.links.open(AuthLink.Malformed(AuthLink.Malformed.Flow.VerifyEmail))

            assertEquals(0, navigator.popToRootCount)
            assertTrue(notices.isEmpty())
            assertFalse(viewModel.state.value.showsLinkNotice)
        }

        @Test
        fun givenNoLink_whenCreated_thenShowsNoLinkNotice() {
            viewModel
            assertFalse(viewModel.state.value.showsLinkNotice)
            assertEquals(0, navigator.popToRootCount)
        }

        @Test
        fun givenTheLinkNotice_whenSubmitting_thenTheNoticeGoes() = runTest {
            viewModel
            auth.links.open(AuthLink.VerifyEmail("654321"))
            viewModel.fill("ada@example.com", "secret123")

            viewModel.submit()

            assertFalse(viewModel.state.value.showsLinkNotice)
        }
    }

    class SecondFactor {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val navigator = NavigatorMock<AuthRoute>()

        @Test
        fun givenSecondFactorRequired_whenSubmitting_thenPushesTheSecondFactorScreen() = runTest {
            val repository = AuthRepositoryMock(outcome = AuthOutcome.SecondFactorRequired)
            val viewModel = LogInViewModel(repository, UserRepositoryMock(), navigator)
            viewModel.fill("ada@example.com", "secret123")

            viewModel.submit()

            assertEquals(listOf(AuthRoute.SecondFactor), navigator.pushes)
            assertNull(viewModel.state.value.error)
            assertFalse(viewModel.state.value.isSending)
        }

        @Test
        fun givenAStepThatEndedExpired_whenTheNoticeIsLeft_thenShowsItOnceAndConsumesIt() = runTest {
            val repository = AuthRepositoryMock()
            val viewModel = LogInViewModel(repository, UserRepositoryMock(), navigator)

            repository.leaveNotice(SignOutReason.SecondFactorExpired)

            assertEquals(SignOutReason.SecondFactorExpired, viewModel.state.value.notice)
            assertTrue(repository.calls.contains(Call.ConsumeLogInNotice))
        }

        @Test
        fun givenAResetWithNoSession_whenTheNoticeIsLeft_thenShowsThePasswordChangedNotice() = runTest {
            val repository = AuthRepositoryMock()
            val viewModel = LogInViewModel(repository, UserRepositoryMock(), navigator)

            repository.leaveNotice(SignOutReason.PasswordReset)

            assertEquals(SignOutReason.PasswordReset, viewModel.state.value.notice)
        }

        @Test
        fun givenANoticeLeftBeforeTheScreenExisted_whenCreated_thenShowsIt() = runTest {
            val repository = AuthRepositoryMock().apply { leaveNotice(SignOutReason.SecondFactorExpired) }

            val viewModel = LogInViewModel(repository, UserRepositoryMock(), navigator)

            assertEquals(SignOutReason.SecondFactorExpired, viewModel.state.value.notice)
        }

        @Test
        fun givenANotice_whenSubmittingAgain_thenTheNoticeGoes() = runTest {
            val repository = AuthRepositoryMock()
            val viewModel = LogInViewModel(repository, UserRepositoryMock(), navigator)
            repository.leaveNotice(SignOutReason.PasswordReset)
            viewModel.fill("ada@example.com", "secret123")

            viewModel.submit()

            assertNull(viewModel.state.value.notice)
        }
    }

    class HandoffLink {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val navigator = NavigatorMock<AuthRoute>()

        @Test
        fun givenAPendingStepAndItsScreenShown_whenTheHandoffArrives_thenKeepsTheCodeForItWithoutNavigating() = runTest {
            val auth = AuthRepositoryMock(hasPendingSecondFactor = true)
            navigator.current = AuthRoute.SecondFactor
            LogInViewModel(auth, UserRepositoryMock(), navigator)

            auth.links.open(AuthLink.SecondFactorHandoff("hand_abc123"))

            assertEquals(AuthLink.SecondFactorHandoff("hand_abc123"), auth.links.keptLinks.first())
            assertTrue(navigator.pushes.isEmpty())
            assertEquals(0, navigator.popToRootCount)
        }

        @Test
        fun givenAPendingStepAndNoSecondFactorScreen_whenTheHandoffArrives_thenPushesItAndKeepsTheCode() = runTest {
            val auth = AuthRepositoryMock(hasPendingSecondFactor = true)
            navigator.current = AuthRoute.LogIn
            LogInViewModel(auth, UserRepositoryMock(), navigator)

            auth.links.open(AuthLink.SecondFactorHandoff("hand_abc123"))

            assertEquals(listOf(AuthRoute.SecondFactor), navigator.pushes)
            assertEquals(AuthLink.SecondFactorHandoff("hand_abc123"), auth.links.keptLinks.first())
        }

        @Test
        fun givenNoPendingStep_whenTheHandoffArrives_thenItIsIgnoredWithNoNavigationNoNoticeAndNothingKept() = runTest {
            val auth = AuthRepositoryMock(hasPendingSecondFactor = false)
            val viewModel = LogInViewModel(auth, UserRepositoryMock(), navigator)

            auth.links.open(AuthLink.SecondFactorHandoff("hand_abc123"))

            assertTrue(navigator.pushes.isEmpty())
            assertEquals(0, navigator.popToRootCount)
            assertFalse(viewModel.state.value.showsLinkNotice)
            assertNull(withTimeoutOrNull(50) { auth.links.keptLinks.first() })
        }

        @Test
        fun givenAHandoffOpenedBeforeTheScreenExistedAndNoStep_whenCreated_thenItIsIgnored() = runTest {
            val auth = AuthRepositoryMock(hasPendingSecondFactor = false)
            auth.links.open(AuthLink.SecondFactorHandoff("hand_abc123"))

            val viewModel = LogInViewModel(auth, UserRepositoryMock(), navigator)

            assertFalse(viewModel.state.value.showsLinkNotice)
            assertTrue(navigator.pushes.isEmpty())
        }
    }
}
