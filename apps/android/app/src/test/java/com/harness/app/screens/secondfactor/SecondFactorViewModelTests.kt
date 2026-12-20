package com.harness.app.screens.secondfactor

import com.harness.app.app.auth.AuthLink
import com.harness.app.app.auth.AuthRoute
import com.harness.app.core.model.AuthError
import com.harness.app.mock.app.NavigatorMock
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.AuthRepositoryMock
import com.harness.app.mock.repository.AuthRepositoryMock.Call
import com.harness.app.mock.services.browser.BrowserLauncherMock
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

private const val passkeyUrl = "https://harness-staging.kevinbudain.fr/second-factor/mobile#token=sftok_abc123"

private fun repository(
    secondFactorResult: Result<Unit> = Result.success(Unit),
    hasPending: Boolean = true,
) = AuthRepositoryMock(secondFactorResult = secondFactorResult, hasPendingSecondFactor = hasPending, passkeyUrl = passkeyUrl)

@RunWith(Enclosed::class)
class SecondFactorViewModelTests {

    class Choice {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenAPendingStep_whenCreated_thenOffersThePasskeyAndTheEmailCode() {
            val navigator = NavigatorMock<AuthRoute>()

            val viewModel = SecondFactorViewModel(repository(), BrowserLauncherMock(), navigator)

            assertEquals(SecondFactorStep.Choice, viewModel.state.value.step)
            assertEquals(0, navigator.popToRootCount)
        }

        @Test
        fun givenNoPendingStep_whenCreated_thenGoesBackToLogIn() {
            val navigator = NavigatorMock<AuthRoute>()

            SecondFactorViewModel(repository(hasPending = false), BrowserLauncherMock(), navigator)

            assertEquals(1, navigator.popToRootCount)
        }
    }

    class Passkey {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val browser = BrowserLauncherMock()
        private val navigator = NavigatorMock<AuthRoute>()

        @Test
        fun givenUsePasskey_thenOpensTheWebPageInTheBrowserAndKeepsTheStep() {
            val viewModel = SecondFactorViewModel(repository(), browser, navigator)

            viewModel.usePasskey()

            assertEquals(listOf(passkeyUrl), browser.urls)
            assertNull(viewModel.state.value.error)
            assertEquals(0, navigator.popToRootCount)
        }

        @Test
        fun givenAnExpiredStep_whenUsingThePasskey_thenGoesBackToLogInAndOpensNothing() {
            val viewModel = SecondFactorViewModel(repository(Result.failure(AuthError.CodeExpired)), browser, navigator)

            viewModel.usePasskey()

            assertTrue(browser.urls.isEmpty())
            assertEquals(1, navigator.popToRootCount)
            assertNull(viewModel.state.value.error)
        }

        @Test
        fun givenAFailedCheck_whenUsingThePasskey_thenShowsTheErrorAndOpensNothing() {
            val viewModel = SecondFactorViewModel(repository(Result.failure(AuthError.Transport)), browser, navigator)

            viewModel.usePasskey()

            assertTrue(browser.urls.isEmpty())
            assertEquals(AuthError.Transport, viewModel.state.value.error)
            assertEquals(0, navigator.popToRootCount)
        }

        @Test
        fun givenTheCheckInFlight_whenUsingThePasskeyTwice_thenChecksAndOpensOnce() = runTest {
            val repository = repository().apply { gate = CompletableDeferred() }
            val viewModel = SecondFactorViewModel(repository, browser, navigator)

            viewModel.usePasskey()
            viewModel.usePasskey()
            repository.gate?.complete(Unit)

            assertEquals(listOf<Call>(Call.CheckSecondFactor), repository.calls)
            assertEquals(listOf(passkeyUrl), browser.urls)
        }

        @Test
        fun givenNoBrowser_whenUsingThePasskey_thenShowsThePasskeyErrorAndKeepsTheStep() {
            val viewModel = SecondFactorViewModel(repository(), BrowserLauncherMock(canOpen = false), navigator)

            viewModel.usePasskey()

            assertEquals(AuthError.PasskeyRejected, viewModel.state.value.error)
            assertEquals(0, navigator.popToRootCount)
        }

        @Test
        fun givenTheStepGone_whenUsingThePasskey_thenGoesBackToLogInAndOpensNothing() {
            val repository = repository().apply { passkeyUrl = null }
            val viewModel = SecondFactorViewModel(repository, browser, navigator)

            viewModel.usePasskey()

            assertTrue(browser.urls.isEmpty())
            assertEquals(1, navigator.popToRootCount)
        }

        @Test
        fun givenTheHandoffLinkArrives_thenExchangesItAndConsumesTheKeptLink() = runTest {
            val repository = repository()
            val viewModel = SecondFactorViewModel(repository, browser, navigator)

            repository.links.keep(AuthLink.SecondFactorHandoff("hand_abc123"))

            assertEquals(listOf<Call>(Call.CompletePasskey("hand_abc123")), repository.calls)
            assertFalse(viewModel.state.value.isWorking)
            assertNull(viewModel.state.value.error)
            // Consumed: a later screen would not replay it.
            assertTrue(repository.calls.size == 1)
        }

        @Test
        fun givenAHandoffKeptBeforeTheScreenExisted_whenCreated_thenExchangesIt() = runTest {
            val repository = repository()
            repository.links.keep(AuthLink.SecondFactorHandoff("hand_abc123"))

            SecondFactorViewModel(repository, browser, navigator)

            assertEquals(listOf<Call>(Call.CompletePasskey("hand_abc123")), repository.calls)
        }

        @Test
        fun givenAFailedExchange_thenKeepsTheStepWithTheErrorAndLetsTheUserRetry() = runTest {
            for (failure in listOf(AuthError.PasskeyRejected, AuthError.Transport, AuthError.Unexpected, AuthError.TooManyAttempts)) {
                val navigator = NavigatorMock<AuthRoute>()
                val repository = repository(Result.failure(failure))
                val viewModel = SecondFactorViewModel(repository, browser, navigator)

                repository.links.keep(AuthLink.SecondFactorHandoff("hand_abc123"))

                assertEquals(failure, viewModel.state.value.error)
                assertEquals(0, navigator.popToRootCount)
                assertFalse(viewModel.state.value.isWorking)
            }
        }

        @Test
        fun givenAnExpiredStepOnTheExchange_thenGoesBackToLogIn() = runTest {
            val repository = repository(Result.failure(AuthError.CodeExpired))
            val viewModel = SecondFactorViewModel(repository, browser, navigator)

            repository.links.keep(AuthLink.SecondFactorHandoff("hand_abc123"))

            assertEquals(1, navigator.popToRootCount)
            assertNull(viewModel.state.value.error)
        }

        @Test
        fun givenAStepGoneOnTheExchange_thenGoesBackToLogIn() = runTest {
            val repository = repository(Result.failure(AuthError.SignedOut))
            SecondFactorViewModel(repository, browser, navigator)

            repository.links.keep(AuthLink.SecondFactorHandoff("hand_abc123"))

            assertEquals(1, navigator.popToRootCount)
        }

        @Test
        fun givenTheExchangeInFlight_thenIsWorking() = runTest {
            val repository = repository().apply { gate = CompletableDeferred() }
            val viewModel = SecondFactorViewModel(repository, browser, navigator)

            repository.links.keep(AuthLink.SecondFactorHandoff("hand_abc123"))

            assertTrue(viewModel.state.value.isWorking)
            repository.gate!!.complete(Unit)
            assertFalse(viewModel.state.value.isWorking)
        }
    }

    class EmailCode {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val navigator = NavigatorMock<AuthRoute>()

        @Test
        fun givenSendACode_thenEmailsItAndShowsTheCodeField() = runTest {
            val repository = repository()
            val viewModel = SecondFactorViewModel(repository, BrowserLauncherMock(), navigator)

            viewModel.showEmailCode()

            assertEquals(listOf<Call>(Call.SendSecondFactorEmailCode), repository.calls)
            assertEquals(SecondFactorStep.EmailCode, viewModel.state.value.step)
            assertFalse(viewModel.state.value.isWorking)
        }

        @Test
        fun givenTheSendFails_thenStaysOnTheChoiceWithTheError() = runTest {
            val viewModel = SecondFactorViewModel(repository(Result.failure(AuthError.TooManyAttempts)), BrowserLauncherMock(), navigator)

            viewModel.showEmailCode()

            assertEquals(SecondFactorStep.Choice, viewModel.state.value.step)
            assertEquals(AuthError.TooManyAttempts, viewModel.state.value.error)
        }

        @Test
        fun givenAPastedTextWithSeparators_thenKeepsTheFirstSixDigits() {
            val viewModel = SecondFactorViewModel(repository(), BrowserLauncherMock(), navigator)

            viewModel.onCodeChange("12 34-56 78")

            assertEquals("123456", viewModel.state.value.code)
        }

        @Test
        fun givenFewerThanSixDigits_thenCannotVerifyAndSendsNothing() = runTest {
            val repository = repository()
            val viewModel = SecondFactorViewModel(repository, BrowserLauncherMock(), navigator)
            viewModel.onCodeChange("12345")

            viewModel.verify()

            assertFalse(viewModel.state.value.canVerify)
            assertTrue(repository.calls.isEmpty())
        }

        @Test
        fun givenSixDigits_whenVerifying_thenSendsTheCodeAndDoesNotNavigate() = runTest {
            val repository = repository()
            val viewModel = SecondFactorViewModel(repository, BrowserLauncherMock(), navigator)
            viewModel.onCodeChange("123456")

            viewModel.verify()

            assertEquals(listOf<Call>(Call.VerifySecondFactorEmailCode("123456")), repository.calls)
            assertEquals(0, navigator.popToRootCount)
            assertNull(viewModel.state.value.error)
        }

        @Test
        fun givenAWrongCode_whenVerifying_thenShowsItUnderTheBoxesAndKeepsTheStep() = runTest {
            val viewModel = SecondFactorViewModel(repository(Result.failure(AuthError.IncorrectCode)), BrowserLauncherMock(), navigator)
            viewModel.onCodeChange("123456")

            viewModel.verify()

            assertEquals(AuthError.IncorrectCode, viewModel.state.value.codeError)
            assertNull(viewModel.state.value.error)
            assertEquals(0, navigator.popToRootCount)
        }

        @Test
        fun givenAShownCodeError_whenTheCodeChanges_thenTheErrorGoes() = runTest {
            val viewModel = SecondFactorViewModel(repository(Result.failure(AuthError.IncorrectCode)), BrowserLauncherMock(), navigator)
            viewModel.onCodeChange("123456")
            viewModel.verify()

            viewModel.onCodeChange("12345")

            assertNull(viewModel.state.value.codeError)
        }

        @Test
        fun givenAnExpiredStepOnVerify_thenGoesBackToLogInInsteadOfLeavingADeadCode() = runTest {
            val viewModel = SecondFactorViewModel(repository(Result.failure(AuthError.CodeExpired)), BrowserLauncherMock(), navigator)
            viewModel.onCodeChange("123456")

            viewModel.verify()

            assertEquals(1, navigator.popToRootCount)
            assertNull(viewModel.state.value.codeError)
            assertNull(viewModel.state.value.error)
        }

        @Test
        fun givenAnExpiredStepOnResend_thenGoesBackToLogIn() = runTest {
            val viewModel = SecondFactorViewModel(repository(Result.failure(AuthError.CodeExpired)), BrowserLauncherMock(), navigator)

            viewModel.resend()

            assertEquals(1, navigator.popToRootCount)
        }

        @Test
        fun givenAnExpiredStepOnTheFirstSend_thenGoesBackToLogIn() = runTest {
            val viewModel = SecondFactorViewModel(repository(Result.failure(AuthError.CodeExpired)), BrowserLauncherMock(), navigator)

            viewModel.showEmailCode()

            assertEquals(1, navigator.popToRootCount)
            assertEquals(SecondFactorStep.Choice, viewModel.state.value.step)
        }

        @Test
        fun givenResend_thenEmailsANewCodeAndKeepsTheField() = runTest {
            val repository = repository()
            val viewModel = SecondFactorViewModel(repository, BrowserLauncherMock(), navigator)
            viewModel.showEmailCode()

            viewModel.resend()

            assertEquals(listOf<Call>(Call.SendSecondFactorEmailCode, Call.SendSecondFactorEmailCode), repository.calls)
            assertEquals(SecondFactorStep.EmailCode, viewModel.state.value.step)
        }

        @Test
        fun givenTheCodeStep_whenSwitchingBackToThePasskey_thenShowsTheChoiceAndClearsTheCodeAndErrors() = runTest {
            val viewModel = SecondFactorViewModel(repository(Result.failure(AuthError.IncorrectCode)), BrowserLauncherMock(), navigator)
            viewModel.onCodeChange("123456")
            viewModel.verify()

            viewModel.showChoice()

            assertEquals(SecondFactorStep.Choice, viewModel.state.value.step)
            assertEquals("", viewModel.state.value.code)
            assertNull(viewModel.state.value.codeError)
            assertEquals(0, navigator.popToRootCount)
        }

        @Test
        fun givenAnActionInFlight_whenTappingAgain_thenSendsOnlyOnce() = runTest {
            val repository = repository().apply { gate = CompletableDeferred() }
            val viewModel = SecondFactorViewModel(repository, BrowserLauncherMock(), navigator)

            viewModel.showEmailCode()
            viewModel.showEmailCode()

            assertEquals(1, repository.calls.size)
            repository.gate!!.complete(Unit)
        }
    }

    class BackToLogIn {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenBackToLogIn_thenDropsTheStepAndPopsToTheRoot() {
            val repository = repository()
            val navigator = NavigatorMock<AuthRoute>()

            SecondFactorViewModel(repository, BrowserLauncherMock(), navigator).showLogIn()

            assertEquals(listOf<Call>(Call.DropSecondFactor), repository.calls)
            assertEquals(1, navigator.popToRootCount)
        }
    }

    class Printing {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenATypedCode_whenPrintingTheState_thenTheCodeIsRedacted() {
            val viewModel = SecondFactorViewModel(repository(), BrowserLauncherMock(), NavigatorMock())
            viewModel.onCodeChange("654321")

            assertFalse(viewModel.state.value.toString().contains("654321"))
        }
    }
}
