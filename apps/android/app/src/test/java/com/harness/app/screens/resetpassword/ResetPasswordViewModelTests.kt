package com.harness.app.screens.resetpassword

import com.harness.app.app.auth.AuthLink
import com.harness.app.app.auth.AuthRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.AuthOutcome
import com.harness.app.core.model.CredentialsError
import com.harness.app.core.model.PendingPasswordReset
import com.harness.app.mock.app.NavigatorMock
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.AuthRepositoryMock
import com.harness.app.mock.repository.AuthRepositoryMock.Call
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private val pending = PendingPasswordReset(email = "ada@example.com", token = "rtok_abc123")

private fun repository(
    result: Result<Unit> = Result.success(Unit),
    requestResult: Result<Unit> = Result.success(Unit),
    outcome: AuthOutcome = AuthOutcome.SignedIn,
) = AuthRepositoryMock(pendingPasswordReset = pending, requestResult = requestResult, resetResult = result, resetOutcome = outcome)

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(Enclosed::class)
class ResetPasswordViewModelTests {

    class Typing {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        private val repository = repository()
        private val viewModel by lazy { ResetPasswordViewModel(repository, NavigatorMock()) }

        @Test
        fun givenThePendingReset_whenCreated_thenShowsItsEmail() {
            assertEquals("ada@example.com", viewModel.state.value.email)
        }

        @Test
        fun givenAPastedTextWithSeparatorsAndExtraDigits_thenKeepsTheFirstSixDigits() {
            viewModel.onCodeChange("12 34-56 78")

            assertEquals("123456", viewModel.state.value.code)
        }

        @Test
        fun givenFewerThanSixDigitsOrAShortPassword_thenCannotSubmit() {
            val cases = listOf("12345" to "newsecret1", "123456" to "short12", "" to "", "123456" to "")
            for ((code, password) in cases) {
                viewModel.onCodeChange(code)
                viewModel.onPasswordChange(password)

                assertFalse("$code/$password", viewModel.state.value.canSubmit)
            }
        }

        @Test
        fun givenSixDigitsAndEightCharacters_thenCanSubmitAndNothingIsSent() {
            viewModel.onCodeChange("123456")
            viewModel.onPasswordChange("12345678")

            assertTrue(viewModel.state.value.canSubmit)
            assertTrue(repository.calls.isEmpty())
        }

        @Test
        fun givenAPasswordOf128And129Characters_thenOnly128IsAccepted() {
            viewModel.onCodeChange("123456")

            viewModel.onPasswordChange("a".repeat(128))
            assertTrue(viewModel.state.value.canSubmit)

            viewModel.onPasswordChange("a".repeat(129))
            assertFalse(viewModel.state.value.canSubmit)
        }

        @Test
        fun givenAShortPasswordEdited_whenTheFieldLosesFocus_thenShowsTheFieldError() {
            viewModel.onPasswordChange("short")
            assertNull(viewModel.state.value.passwordError)

            viewModel.onPasswordBlur()

            assertEquals(CredentialsError.InvalidPassword, viewModel.state.value.passwordError)
        }

        @Test
        fun givenAShownPasswordError_whenThePasswordBecomesValid_thenTheErrorGoesAway() {
            viewModel.onPasswordChange("short")
            viewModel.onPasswordBlur()

            viewModel.onPasswordChange("newsecret1")

            assertNull(viewModel.state.value.passwordError)
        }

        @Test
        fun givenAShownCodeError_whenTheCodeChanges_thenTheErrorGoesAway() = runTest {
            val viewModel = ResetPasswordViewModel(repository(Result.failure(AuthError.IncorrectCode)), NavigatorMock())
            viewModel.onCodeChange("123456")
            viewModel.onPasswordChange("newsecret1")
            viewModel.submit()
            assertEquals(AuthError.IncorrectCode, viewModel.state.value.codeError)

            viewModel.onCodeChange("12345")

            assertNull(viewModel.state.value.codeError)
        }
    }

    class Submit {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        private fun ResetPasswordViewModel.fill() {
            onCodeChange("123456")
            onPasswordChange("newsecret1")
        }

        @Test
        fun givenCodeAndPassword_whenSubmitting_thenResetsAndDoesNotNavigate() = runTest {
            val repository = repository()
            val navigator = NavigatorMock<AuthRoute>()
            val viewModel = ResetPasswordViewModel(repository, navigator)
            viewModel.fill()

            viewModel.submit()

            assertEquals(listOf<Call>(Call.ResetPassword("123456", "newsecret1")), repository.calls)
            assertFalse(viewModel.state.value.isSending)
            assertEquals(0, navigator.popCount)
            assertTrue(navigator.pushes.isEmpty())
        }

        @Test
        fun givenAnIncompleteForm_whenSubmitting_thenSendsNothing() = runTest {
            val repository = repository()
            val viewModel = ResetPasswordViewModel(repository, NavigatorMock())
            viewModel.onCodeChange("12345")
            viewModel.onPasswordChange("newsecret1")

            viewModel.submit()

            assertTrue(repository.calls.isEmpty())
        }

        @Test
        fun givenIncorrectOrExpiredCode_whenSubmitting_thenSetsTheCodeErrorAndKeepsTheCodeAndThePassword() = runTest {
            for (error in listOf(AuthError.IncorrectCode, AuthError.CodeExpired)) {
                val viewModel = ResetPasswordViewModel(repository(Result.failure(error)), NavigatorMock())
                viewModel.fill()

                viewModel.submit()

                assertEquals(error, viewModel.state.value.codeError)
                assertNull(viewModel.state.value.error)
                assertEquals("123456", viewModel.state.value.code)
                assertEquals("newsecret1", viewModel.state.value.password)
            }
        }

        @Test
        fun givenTooManyAttempts_whenSubmitting_thenSetsTheBannerAndKeepsThePassword() = runTest {
            val viewModel = ResetPasswordViewModel(repository(Result.failure(AuthError.TooManyAttempts)), NavigatorMock())
            viewModel.fill()

            viewModel.submit()

            assertEquals(AuthError.TooManyAttempts, viewModel.state.value.error)
            assertNull(viewModel.state.value.codeError)
            assertEquals("newsecret1", viewModel.state.value.password)
        }

        @Test
        fun givenTransportOrUnexpectedError_whenSubmitting_thenSetsTheBannerAndStaysOnTheScreen() = runTest {
            for (error in listOf(AuthError.Transport, AuthError.Unexpected)) {
                val navigator = NavigatorMock<AuthRoute>()
                val viewModel = ResetPasswordViewModel(repository(Result.failure(error)), navigator)
                viewModel.fill()

                viewModel.submit()

                assertEquals(error, viewModel.state.value.error)
                assertEquals(0, navigator.popCount)
            }
        }

        @Test
        fun givenAChangedPasswordWithNoSession_whenSubmitting_thenGoesBackToLogInWithoutAnError() = runTest {
            val navigator = NavigatorMock<AuthRoute>()
            val viewModel = ResetPasswordViewModel(repository(outcome = AuthOutcome.PasswordChanged), navigator)
            viewModel.fill()

            viewModel.submit()

            assertEquals(1, navigator.popToRootCount)
            assertNull(viewModel.state.value.error)
            assertNull(viewModel.state.value.codeError)
            assertFalse(viewModel.state.value.isSending)
        }

        @Test
        fun givenASession_whenSubmitting_thenDoesNotNavigate() = runTest {
            val navigator = NavigatorMock<AuthRoute>()
            val viewModel = ResetPasswordViewModel(repository(), navigator)
            viewModel.fill()

            viewModel.submit()

            assertEquals(0, navigator.popToRootCount)
            assertEquals(0, navigator.popCount)
        }

        @Test
        fun givenNoPendingReset_whenSubmitting_thenPopsToLogIn() = runTest {
            val navigator = NavigatorMock<AuthRoute>()
            val viewModel = ResetPasswordViewModel(repository(Result.failure(AuthError.SignedOut)), navigator)
            viewModel.fill()

            viewModel.submit()

            assertEquals(1, navigator.popCount)
            assertNull(viewModel.state.value.error)
        }

        @Test
        fun givenSubmitInFlight_thenIsSendingAndCannotSubmitTwice() = runTest {
            val repository = repository().apply { gate = CompletableDeferred() }
            val viewModel = ResetPasswordViewModel(repository, NavigatorMock())
            viewModel.fill()

            viewModel.submit()
            viewModel.submit()

            assertTrue(viewModel.state.value.isSending)
            assertFalse(viewModel.state.value.canSubmit)
            assertEquals(1, repository.calls.size)
            repository.gate!!.complete(Unit)
        }

        @Test
        fun givenAnEarlierError_whenSubmittingAgain_thenClearsItWhileSending() = runTest {
            val repository = repository(Result.failure(AuthError.TooManyAttempts)).apply { gate = CompletableDeferred() }
            val viewModel = ResetPasswordViewModel(repository, NavigatorMock())
            viewModel.fill()
            viewModel.submit()
            repository.gate!!.complete(Unit)
            assertEquals(AuthError.TooManyAttempts, viewModel.state.value.error)
            repository.gate = CompletableDeferred()

            viewModel.submit()

            assertNull(viewModel.state.value.error)
            repository.gate!!.complete(Unit)
        }
    }

    class Resend {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        private fun TestScope.waitForResendToBecomeAvailable() {
            advanceTimeBy(60_000)
            runCurrent()
        }

        @Test
        fun givenTheScreenJustShown_thenTheCountdownIsRunningAndResendIsNotAvailable() {
            val state = ResetPasswordViewModel(repository(), NavigatorMock()).state.value

            assertEquals(60, state.resendSeconds)
            assertFalse(state.canResend)
            assertEquals(CountdownAnnouncement.Started, state.countdownAnnouncement)
        }

        @Test
        fun givenTheScreenJustShown_whenResending_thenSendsNothing() = runTest {
            val repository = repository()

            ResetPasswordViewModel(repository, NavigatorMock()).resend()

            assertTrue(repository.calls.isEmpty())
        }

        @Test
        fun givenTheCountdown_whenTimePasses_thenTicksEverySecondAndEndsAfterSixtySeconds() = runTest {
            val viewModel = ResetPasswordViewModel(repository(), NavigatorMock())

            advanceTimeBy(1_000)
            runCurrent()
            assertEquals(59, viewModel.state.value.resendSeconds)

            advanceTimeBy(58_999)
            runCurrent()
            assertEquals(1, viewModel.state.value.resendSeconds)

            advanceTimeBy(1)
            runCurrent()
            assertEquals(0, viewModel.state.value.resendSeconds)
            assertTrue(viewModel.state.value.canResend)
            assertEquals(CountdownAnnouncement.Ended, viewModel.state.value.countdownAnnouncement)
        }

        @Test
        fun givenTheCountdownEnded_whenResending_thenRequestsANewCodeForTheSameEmailAndRestartsTheCountdown() = runTest {
            val repository = repository()
            val viewModel = ResetPasswordViewModel(repository, NavigatorMock())
            waitForResendToBecomeAvailable()
            assertTrue(viewModel.state.value.canResend)

            viewModel.resend()

            assertEquals(listOf<Call>(Call.RequestPasswordReset("ada@example.com")), repository.calls)
            assertEquals(60, viewModel.state.value.resendSeconds)
            assertFalse(viewModel.state.value.canResend)
            assertEquals(CountdownAnnouncement.Started, viewModel.state.value.countdownAnnouncement)
        }

        @Test
        fun givenTheCountdownRunning_whenResendingAgain_thenSendsNothing() = runTest {
            val repository = repository()
            val viewModel = ResetPasswordViewModel(repository, NavigatorMock())
            waitForResendToBecomeAvailable()
            viewModel.resend()

            viewModel.resend()

            assertEquals(1, repository.calls.size)
        }

        @Test
        fun givenTooManyAttempts_whenResending_thenSetsTheBannerAndStartsNoNewCountdown() = runTest {
            val viewModel = ResetPasswordViewModel(repository(requestResult = Result.failure(AuthError.TooManyAttempts)), NavigatorMock())
            waitForResendToBecomeAvailable()

            viewModel.resend()

            assertEquals(AuthError.TooManyAttempts, viewModel.state.value.error)
            assertEquals(0, viewModel.state.value.resendSeconds)
        }

        @Test
        fun givenAShownExpiredCodeError_whenResendingTheNextCode_thenTheErrorGoesAwayAndThePasswordIsKept() = runTest {
            val viewModel = ResetPasswordViewModel(repository(Result.failure(AuthError.CodeExpired)), NavigatorMock())
            viewModel.onCodeChange("123456")
            viewModel.onPasswordChange("newsecret1")
            viewModel.submit()
            assertEquals(AuthError.CodeExpired, viewModel.state.value.codeError)
            waitForResendToBecomeAvailable()

            viewModel.resend()

            assertNull(viewModel.state.value.codeError)
            assertEquals("newsecret1", viewModel.state.value.password)
        }
    }

    class Navigation {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun whenGoingBackToLogIn_thenDropsThePendingResetAndPops() {
            val repository = repository()
            val navigator = NavigatorMock<AuthRoute>()

            ResetPasswordViewModel(repository, navigator).backToLogIn()

            assertEquals(listOf<Call>(Call.DropPasswordReset), repository.calls)
            assertEquals(1, navigator.popCount)
        }
    }

    class Printing {
        @Test
        fun givenATypedCodeAndPassword_whenPrintingTheState_thenBothAreRedacted() {
            val state = ResetPasswordUiState(email = "ada@example.com", code = "987654", password = "hunter2hunter2")

            assertFalse(state.toString().contains("987654"))
            assertFalse(state.toString().contains("hunter2hunter2"))
            assertTrue(state.toString().contains("ada@example.com"))
        }
    }

    class IncomingLink {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val repository = repository()
        private val viewModel by lazy { ResetPasswordViewModel(repository, NavigatorMock()) }

        @Test
        fun givenAResetLink_whenItArrives_thenSetsItsCodeWithoutResetting() {
            viewModel
            repository.links.keep(AuthLink.ResetPassword("654321"))

            assertEquals("654321", viewModel.state.value.code)
            assertTrue(repository.calls.none { it is AuthRepositoryMock.Call.ResetPassword })
        }

        @Test
        fun givenTypedText_whenALinkArrives_thenTheCodeReplacesIt() {
            viewModel.onCodeChange("12")

            repository.links.keep(AuthLink.ResetPassword("654321"))

            assertEquals("654321", viewModel.state.value.code)
        }

        @Test
        fun givenAVerifyLink_whenItArrives_thenIsIgnored() {
            viewModel
            repository.links.keep(AuthLink.VerifyEmail("654321"))

            assertEquals("", viewModel.state.value.code)
        }
    }
}
