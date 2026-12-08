package com.harness.app.screens.confirmemail

import com.harness.app.app.main.AppLink
import com.harness.app.app.main.AppRoute
import com.harness.app.core.model.AuthError
import com.harness.app.mock.app.NavigatorMock
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.UserRepositoryMock
import com.harness.app.mock.repository.UserRepositoryMock.Call
import com.harness.app.screens.checkemail.CountdownAnnouncement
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

private fun repository(error: AuthError? = null) =
    UserRepositoryMock(pendingEmailChange = "new@example.com", actionError = error)

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(Enclosed::class)
class ConfirmEmailViewModelTests {

    class Typing {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val repository = repository()
        private val viewModel by lazy { ConfirmEmailViewModel(repository, NavigatorMock()) }

        @Test
        fun givenAPendingChange_whenCreated_thenShowsTheNewEmail() {
            assertEquals("new@example.com", viewModel.state.value.email)
        }

        @Test
        fun givenFewerThanSixDigits_thenCannotVerify() {
            for (code in listOf("", "1", "12345")) {
                viewModel.onCodeChange(code)

                assertFalse(code, viewModel.state.value.canVerify)
            }
        }

        @Test
        fun givenSixDigits_thenCanVerifyAndNothingIsSent() {
            viewModel.onCodeChange("123456")

            assertTrue(viewModel.state.value.canVerify)
            assertTrue(repository.calls.isEmpty())
        }

        @Test
        fun givenAPastedTextWithSeparators_thenKeepsTheFirstSixDigits() {
            viewModel.onCodeChange("12 34-56 78")

            assertEquals("123456", viewModel.state.value.code)
        }

        @Test
        fun givenAShownCodeError_whenTheCodeChanges_thenTheErrorGoesAway() = runTest {
            val viewModel = ConfirmEmailViewModel(repository(AuthError.IncorrectCode), NavigatorMock())
            viewModel.onCodeChange("123456")
            viewModel.verify()

            viewModel.onCodeChange("12345")

            assertNull(viewModel.state.value.codeError)
        }
    }

    class Verify {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val navigator = NavigatorMock<AppRoute>()

        @Test
        fun givenSixDigits_whenVerifying_thenCallsTheRepositoryAndPopsToTheRoot() = runTest {
            val repository = repository()
            val viewModel = ConfirmEmailViewModel(repository, navigator)
            viewModel.onCodeChange("123456")

            viewModel.verify()

            assertEquals(listOf<Call>(Call.ConfirmEmailChange("123456")), repository.calls)
            assertEquals(1, navigator.popToRootCount)
            assertEquals(0, navigator.popCount)
            assertFalse(viewModel.state.value.isSending)
        }

        @Test
        fun givenIncompleteCode_whenVerifying_thenSendsNothing() = runTest {
            val repository = repository()
            val viewModel = ConfirmEmailViewModel(repository, navigator)
            viewModel.onCodeChange("12345")

            viewModel.verify()

            assertTrue(repository.calls.isEmpty())
        }

        @Test
        fun givenIncorrectOrExpiredCode_whenVerifying_thenSetsTheCodeErrorAndStays() = runTest {
            for (error in listOf(AuthError.IncorrectCode, AuthError.CodeExpired)) {
                val viewModel = ConfirmEmailViewModel(repository(error), navigator)
                viewModel.onCodeChange("123456")

                viewModel.verify()

                assertEquals(error, viewModel.state.value.codeError)
                assertNull(viewModel.state.value.error)
            }
            assertEquals(0, navigator.popCount)
        }

        @Test
        fun givenEmailTakenOrTransportOrTooManyAttempts_whenVerifying_thenSetsTheBanner() = runTest {
            for (error in listOf(AuthError.EmailTaken, AuthError.Transport, AuthError.TooManyAttempts)) {
                val viewModel = ConfirmEmailViewModel(repository(error), navigator)
                viewModel.onCodeChange("123456")

                viewModel.verify()

                assertEquals(error, viewModel.state.value.error)
                assertNull(viewModel.state.value.codeError)
            }
            assertEquals(0, navigator.popCount)
        }

        @Test
        fun givenTheSessionEnded_whenVerifying_thenShowsNoBannerBecauseTheRootSwaps() = runTest {
            val viewModel = ConfirmEmailViewModel(repository(AuthError.SignedOut), navigator)
            viewModel.onCodeChange("123456")

            viewModel.verify()

            assertNull(viewModel.state.value.error)
        }

        @Test
        fun givenVerifyInFlight_thenIsSendingAndCannotVerifyTwice() = runTest {
            val repository = repository().apply { gate = CompletableDeferred() }
            val viewModel = ConfirmEmailViewModel(repository, navigator)
            viewModel.onCodeChange("123456")

            viewModel.verify()
            viewModel.verify()

            assertTrue(viewModel.state.value.isSending)
            assertFalse(viewModel.state.value.canVerify)
            assertEquals(1, repository.calls.size)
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
        fun givenTheScreenJustShown_thenTheCountdownRunsAndResendIsNotAvailable() {
            val state = ConfirmEmailViewModel(repository(), NavigatorMock()).state.value

            assertEquals(60, state.resendSeconds)
            assertFalse(state.canResend)
            assertEquals(CountdownAnnouncement.Started, state.countdownAnnouncement)
        }

        @Test
        fun givenTheCountdownEnded_whenResending_thenRequestsANewCodeAndRestartsTheCountdown() = runTest {
            val repository = repository()
            val viewModel = ConfirmEmailViewModel(repository, NavigatorMock())
            waitForResendToBecomeAvailable()
            assertEquals(0, viewModel.state.value.resendSeconds)
            assertTrue(viewModel.state.value.canResend)

            viewModel.resend()

            assertEquals(listOf<Call>(Call.ResendEmailChange), repository.calls)
            assertEquals(60, viewModel.state.value.resendSeconds)
        }

        @Test
        fun givenTheScreenJustShown_whenResending_thenSendsNothing() = runTest {
            val repository = repository()

            ConfirmEmailViewModel(repository, NavigatorMock()).resend()

            assertTrue(repository.calls.isEmpty())
        }

        @Test
        fun givenTheCountdown_thenTheAnnouncementChangesOnlyAtStartAndEnd() = runTest {
            val viewModel = ConfirmEmailViewModel(repository(), NavigatorMock())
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
        fun givenTooManyAttempts_whenResending_thenSetsTheBannerAndStartsNoCountdown() = runTest {
            val viewModel = ConfirmEmailViewModel(repository(AuthError.TooManyAttempts), NavigatorMock())
            waitForResendToBecomeAvailable()

            viewModel.resend()

            assertEquals(AuthError.TooManyAttempts, viewModel.state.value.error)
            assertEquals(0, viewModel.state.value.resendSeconds)
        }

        @Test
        fun givenTransportError_whenResending_thenSetsTheGenericBanner() = runTest {
            val viewModel = ConfirmEmailViewModel(repository(AuthError.Transport), NavigatorMock())
            waitForResendToBecomeAvailable()

            viewModel.resend()

            assertEquals(AuthError.Transport, viewModel.state.value.error)
        }
    }

    class Cancel {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenAPendingChange_whenGoingBack_thenPopsAndClearsItWithoutAnyRequest() = runTest {
            val repository = repository()
            val navigator = NavigatorMock<AppRoute>()

            ConfirmEmailViewModel(repository, navigator).back()

            assertEquals(1, navigator.popCount)
            assertNull(repository.pendingEmailChange)
            assertEquals(listOf<Call>(Call.CancelEmailChange), repository.calls)
        }
    }

    class Printing {
        @Test
        fun givenATypedCode_whenPrintingTheState_thenTheCodeIsRedacted() {
            val state = ConfirmEmailUiState(email = "new@example.com", code = "987654")

            assertFalse(state.toString().contains("987654"))
            assertTrue(state.toString().contains("new@example.com"))
        }
    }

    class IncomingLink {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val repository = repository()
        private val viewModel by lazy { ConfirmEmailViewModel(repository, NavigatorMock()) }

        @Test
        fun givenAnEmailChangeLink_whenItArrives_thenSetsItsCodeWithoutConfirming() {
            viewModel
            repository.incoming.tryEmit(AppLink.ConfirmEmail("654321"))

            assertEquals("654321", viewModel.state.value.code)
            assertTrue(repository.calls.none { it is UserRepositoryMock.Call.ConfirmEmailChange })
        }

        @Test
        fun givenTypedText_whenALinkArrives_thenTheCodeReplacesIt() {
            viewModel.onCodeChange("12")

            repository.incoming.tryEmit(AppLink.ConfirmEmail("654321"))

            assertEquals("654321", viewModel.state.value.code)
        }
    }
}
