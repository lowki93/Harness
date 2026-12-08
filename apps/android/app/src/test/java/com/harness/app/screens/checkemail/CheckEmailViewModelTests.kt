package com.harness.app.screens.checkemail

import com.harness.app.app.auth.AuthLink
import com.harness.app.app.auth.AuthRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.PendingVerification
import com.harness.app.mock.app.NavigatorMock
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.AuthRepositoryMock
import com.harness.app.mock.repository.AuthRepositoryMock.Call
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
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

private val pending = PendingVerification(email = "ada@example.com", token = "vtok_abc123")

private fun repository(result: Result<Unit> = Result.success(Unit)) = AuthRepositoryMock(result, pendingVerification = pending)

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(Enclosed::class)
class CheckEmailViewModelTests {

    class Typing {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val repository = repository()
        private val viewModel = CheckEmailViewModel(repository, NavigatorMock())

        @Test
        fun givenThePendingVerification_whenCreated_thenShowsItsEmail() {
            assertEquals("ada@example.com", viewModel.state.value.email)
        }

        @Test
        fun givenFewerThanSixDigits_thenCannotVerify() {
            for (code in listOf("", "1", "12345")) {
                viewModel.onCodeChange(code)

                assertFalse(code, viewModel.state.value.canVerify)
            }
        }

        @Test
        fun givenSixDigits_thenCanVerifyAndNothingIsSent() = runTest {
            viewModel.onCodeChange("123456")

            assertTrue(viewModel.state.value.canVerify)
            assertTrue(repository.calls.isEmpty())
        }

        @Test
        fun givenAPastedTextWithSeparatorsAndExtraDigits_thenKeepsTheFirstSixDigits() {
            viewModel.onCodeChange("12 34-56 78")

            assertEquals("123456", viewModel.state.value.code)
        }

        @Test
        fun givenNonDigits_thenTheyAreDropped() {
            viewModel.onCodeChange("1a2b")

            assertEquals("12", viewModel.state.value.code)
        }

        @Test
        fun givenAShownCodeError_whenTheCodeChanges_thenTheErrorGoesAway() = runTest {
            val viewModel = CheckEmailViewModel(repository(Result.failure(AuthError.IncorrectCode)), NavigatorMock())
            viewModel.onCodeChange("123456")
            viewModel.verify()

            viewModel.onCodeChange("12345")

            assertNull(viewModel.state.value.codeError)
        }
    }

    class Verify {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenSixDigits_whenVerifying_thenCallsVerifyWithTheCode() = runTest {
            val repository = repository()
            val viewModel = CheckEmailViewModel(repository, NavigatorMock())
            viewModel.onCodeChange("123456")

            viewModel.verify()

            assertEquals(listOf<Call>(Call.Verify("123456")), repository.calls)
            assertFalse(viewModel.state.value.isSending)
        }

        @Test
        fun givenIncompleteCode_whenVerifying_thenSendsNothing() = runTest {
            val repository = repository()
            val viewModel = CheckEmailViewModel(repository, NavigatorMock())
            viewModel.onCodeChange("12345")

            viewModel.verify()

            assertTrue(repository.calls.isEmpty())
        }

        @Test
        fun givenIncorrectCodeOrExpiredCode_whenVerifying_thenSetsTheCodeErrorAndKeepsTheCode() = runTest {
            for (error in listOf(AuthError.IncorrectCode, AuthError.CodeExpired)) {
                val viewModel = CheckEmailViewModel(repository(Result.failure(error)), NavigatorMock())
                viewModel.onCodeChange("123456")

                viewModel.verify()

                assertEquals(error, viewModel.state.value.codeError)
                assertNull(viewModel.state.value.error)
                assertEquals("123456", viewModel.state.value.code)
            }
        }

        @Test
        fun givenTooManyAttempts_whenVerifying_thenSetsTheBanner() = runTest {
            val viewModel = CheckEmailViewModel(repository(Result.failure(AuthError.TooManyAttempts)), NavigatorMock())
            viewModel.onCodeChange("123456")

            viewModel.verify()

            assertEquals(AuthError.TooManyAttempts, viewModel.state.value.error)
            assertNull(viewModel.state.value.codeError)
        }

        @Test
        fun givenTransportOrUnexpectedError_whenVerifying_thenSetsTheBannerAndStaysOnTheScreen() = runTest {
            for (error in listOf(AuthError.Transport, AuthError.Unexpected)) {
                val navigator = NavigatorMock<AuthRoute>()
                val viewModel = CheckEmailViewModel(repository(Result.failure(error)), navigator)
                viewModel.onCodeChange("123456")

                viewModel.verify()

                assertEquals(error, viewModel.state.value.error)
                assertEquals(0, navigator.popCount)
            }
        }

        @Test
        fun givenAStaleToken_whenVerifying_thenPopsToLogIn() = runTest {
            val navigator = NavigatorMock<AuthRoute>()
            val viewModel = CheckEmailViewModel(repository(Result.failure(AuthError.SignedOut)), navigator)
            viewModel.onCodeChange("123456")

            viewModel.verify()

            assertEquals(1, navigator.popCount)
            assertNull(viewModel.state.value.error)
        }

        @Test
        fun givenVerifyInFlight_thenIsSendingAndCannotVerifyOrSendTwice() = runTest {
            val repository = repository().apply { gate = CompletableDeferred() }
            val viewModel = CheckEmailViewModel(repository, NavigatorMock())
            viewModel.onCodeChange("123456")

            viewModel.verify()
            viewModel.verify()

            assertTrue(viewModel.state.value.isSending)
            assertFalse(viewModel.state.value.canVerify)
            assertEquals(1, repository.calls.size)
            repository.gate!!.complete(Unit)
        }

        @Test
        fun givenAnEarlierError_whenVerifyingAgain_thenClearsItWhileSending() = runTest {
            val repository = repository(Result.failure(AuthError.TooManyAttempts)).apply { gate = CompletableDeferred() }
            val viewModel = CheckEmailViewModel(repository, NavigatorMock())
            viewModel.onCodeChange("123456")
            viewModel.verify()
            repository.gate!!.complete(Unit)
            assertEquals(AuthError.TooManyAttempts, viewModel.state.value.error)
            repository.gate = CompletableDeferred()

            viewModel.verify()

            assertNull(viewModel.state.value.error)
            repository.gate!!.complete(Unit)
        }
    }

    class Resend {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        /** Lets the entry countdown run out, so Resend code is available again. */
        private fun TestScope.waitForResendToBecomeAvailable() {
            advanceTimeBy(60_000)
            runCurrent()
        }

        @Test
        fun givenTheScreenJustShown_thenTheCountdownIsRunningAndResendIsNotAvailable() {
            val state = CheckEmailViewModel(repository(), NavigatorMock()).state.value

            assertEquals(60, state.resendSeconds)
            assertFalse(state.canResend)
            assertEquals(CountdownAnnouncement.Started, state.countdownAnnouncement)
        }

        @Test
        fun givenTheScreenJustShown_whenResending_thenSendsNothing() = runTest {
            val repository = repository()
            val viewModel = CheckEmailViewModel(repository, NavigatorMock())

            viewModel.resend()

            assertTrue(repository.calls.isEmpty())
        }

        @Test
        fun givenTheEntryCountdownEnded_whenResending_thenRequestsANewCodeAndStartsTheCountdown() = runTest {
            val repository = repository()
            val viewModel = CheckEmailViewModel(repository, NavigatorMock())
            waitForResendToBecomeAvailable()
            assertTrue(viewModel.state.value.canResend)

            viewModel.resend()

            assertEquals(listOf<Call>(Call.ResendVerification), repository.calls)
            assertEquals(60, viewModel.state.value.resendSeconds)
            assertFalse(viewModel.state.value.canResend)
            assertEquals(CountdownAnnouncement.Started, viewModel.state.value.countdownAnnouncement)
        }

        @Test
        fun givenTheCountdownRunning_whenResendingAgain_thenSendsNothing() = runTest {
            val repository = repository()
            val viewModel = CheckEmailViewModel(repository, NavigatorMock())
            waitForResendToBecomeAvailable()
            viewModel.resend()

            viewModel.resend()

            assertEquals(1, repository.calls.size)
        }

        @Test
        fun givenTheCountdown_whenTimePasses_thenTicksEverySecondAndEndsAfterSixtySeconds() = runTest {
            val viewModel = CheckEmailViewModel(repository(), NavigatorMock())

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
        fun givenTheCountdown_thenTheAnnouncementChangesOnlyAtStartAndEnd() = runTest {
            val viewModel = CheckEmailViewModel(repository(), NavigatorMock())
            val announcements = mutableListOf<CountdownAnnouncement?>()
            backgroundScope.launch {
                viewModel.state.map { it.countdownAnnouncement }.distinctUntilChanged().collect { announcements += it }
            }

            runCurrent()
            advanceTimeBy(60_000)
            runCurrent()

            assertEquals(listOf(CountdownAnnouncement.Started, CountdownAnnouncement.Ended), announcements)
        }

        @Test
        fun givenTheCountdownEnded_whenResendingAgain_thenStartsANewOne() = runTest {
            val repository = repository()
            val viewModel = CheckEmailViewModel(repository, NavigatorMock())
            waitForResendToBecomeAvailable()
            viewModel.resend()
            waitForResendToBecomeAvailable()

            viewModel.resend()

            assertEquals(2, repository.calls.size)
            assertEquals(60, viewModel.state.value.resendSeconds)
            assertEquals(CountdownAnnouncement.Started, viewModel.state.value.countdownAnnouncement)
        }

        @Test
        fun givenTooManyAttempts_whenResending_thenSetsTheBannerAndStartsNoNewCountdown() = runTest {
            val viewModel = CheckEmailViewModel(repository(Result.failure(AuthError.TooManyAttempts)), NavigatorMock())

            waitForResendToBecomeAvailable()

            viewModel.resend()

            assertEquals(AuthError.TooManyAttempts, viewModel.state.value.error)
            assertEquals(0, viewModel.state.value.resendSeconds)
            assertEquals(CountdownAnnouncement.Ended, viewModel.state.value.countdownAnnouncement)
        }

        @Test
        fun givenTransportError_whenResending_thenSetsTheBannerAndStaysOnTheScreen() = runTest {
            val navigator = NavigatorMock<AuthRoute>()
            val viewModel = CheckEmailViewModel(repository(Result.failure(AuthError.Transport)), navigator)

            waitForResendToBecomeAvailable()

            viewModel.resend()

            assertEquals(AuthError.Transport, viewModel.state.value.error)
            assertEquals(0, navigator.popCount)
        }

        @Test
        fun givenAStaleToken_whenResending_thenPopsToLogIn() = runTest {
            val navigator = NavigatorMock<AuthRoute>()
            val viewModel = CheckEmailViewModel(repository(Result.failure(AuthError.SignedOut)), navigator)

            waitForResendToBecomeAvailable()

            viewModel.resend()

            assertEquals(1, navigator.popCount)
        }

        @Test
        fun givenAShownExpiredCodeError_whenResendingTheNextCode_thenTheErrorGoesAway() = runTest {
            val repository = AuthRepositoryMock(verifyResult = Result.failure(AuthError.CodeExpired), pendingVerification = pending)
            val viewModel = CheckEmailViewModel(repository, NavigatorMock())
            viewModel.onCodeChange("123456")
            viewModel.verify()
            assertEquals(AuthError.CodeExpired, viewModel.state.value.codeError)
            waitForResendToBecomeAvailable()

            viewModel.resend()

            assertNull(viewModel.state.value.codeError)
        }
    }

    class Navigation {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun whenGoingBackToLogIn_thenPopsAndCallsNoRepositoryAction() = runTest {
            val navigator = NavigatorMock<AuthRoute>()
            val repository = repository()

            CheckEmailViewModel(repository, navigator).backToLogIn()

            assertEquals(1, navigator.popCount)
            assertTrue(repository.calls.isEmpty())
        }
    }

    class Printing {
        @Test
        fun givenATypedCode_whenPrintingTheState_thenTheCodeIsRedacted() {
            val state = CheckEmailUiState(email = "ada@example.com", code = "987654")

            assertFalse(state.toString().contains("987654"))
            assertTrue(state.toString().contains("ada@example.com"))
        }
    }

    class IncomingLink {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val repository = repository()
        private val viewModel by lazy { CheckEmailViewModel(repository, NavigatorMock()) }

        @Test
        fun givenAVerifyLink_whenItArrives_thenSetsItsCodeWithoutVerifying() {
            viewModel
            repository.links.keep(AuthLink.VerifyEmail("654321"))

            assertEquals("654321", viewModel.state.value.code)
            assertTrue(repository.calls.none { it is Call.Verify })
        }

        @Test
        fun givenTypedText_whenALinkArrives_thenTheCodeReplacesIt() {
            viewModel.onCodeChange("12")

            repository.links.keep(AuthLink.VerifyEmail("654321"))

            assertEquals("654321", viewModel.state.value.code)
        }

        @Test
        fun givenALinkKeptBeforeTheScreenExisted_whenItIsCreated_thenShowsTheCodePrefilledOnce() {
            repository.links.keep(AuthLink.VerifyEmail("654321"))

            assertEquals("654321", viewModel.state.value.code)
            viewModel.onCodeChange("1")
            assertEquals("1", viewModel.state.value.code)
        }

        @Test
        fun givenTheScreenShown_whenALinkNoticeIsRaised_thenShowsItUntilTheCodeChanges() {
            viewModel
            repository.links.showNotice()
            assertTrue(viewModel.state.value.showsLinkNotice)

            viewModel.onCodeChange("1")

            assertFalse(viewModel.state.value.showsLinkNotice)
        }

        @Test
        fun givenAResetLink_whenItArrives_thenIsIgnored() {
            viewModel
            repository.links.keep(AuthLink.ResetPassword("654321"))

            assertEquals("", viewModel.state.value.code)
        }
    }
}
