package com.harness.app.screens.confirmemail

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.app.Navigator
import com.harness.app.app.main.AppLink
import com.harness.app.app.main.AppRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.repository.UserRepository
import com.harness.app.screens.checkemail.CountdownAnnouncement
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

internal data class ConfirmEmailUiState(
    val email: String,
    val code: String = "",
    /** `IncorrectCode` or `CodeExpired`, shown under the boxes. */
    val codeError: AuthError? = null,
    /** Any other failure, shown in the banner. */
    val error: AuthError? = null,
    val isSending: Boolean = false,
    val isResending: Boolean = false,
    /** Seconds left before Resend code is available again; 0 when it is. */
    val resendSeconds: Int = 0,
    val countdownAnnouncement: CountdownAnnouncement? = null,
    /** A link of another flow was opened while this screen is shown: open it where the code was asked for, or type the code (D31). */
    val showsLinkNotice: Boolean = false,
) {
    /** Six digits and nothing in flight; there is no auto-submit (ADR-0020). */
    val canVerify: Boolean get() = !isSending && VerificationCode.parse(code) != null

    val canResend: Boolean get() = !isSending && !isResending && resendSeconds == 0

    /** Never prints the typed code. */
    override fun toString(): String =
        "ConfirmEmailUiState(email=$email, code=redacted, codeError=$codeError, error=$error, isSending=$isSending, " +
            "isResending=$isResending, resendSeconds=$resendSeconds, countdownAnnouncement=$countdownAnnouncement)"
}

internal class ConfirmEmailViewModel(
    private val repository: UserRepository,
    private val navigator: Navigator<AppRoute>,
) : ViewModel() {

    private val mutableState = MutableStateFlow(ConfirmEmailUiState(email = repository.pendingEmailChange.orEmpty()))
    val state: StateFlow<ConfirmEmailUiState> = mutableState.asStateFlow()

    // A code was just sent to reach this screen, so Resend code waits 60 s from the start (D13).
    init {
        startCountdown()
        // A link sets the code, replacing the text, and never confirms (D8, AC3, AC6).
        viewModelScope.launch {
            repository.links.keptLinks.filterIsInstance<AppLink.ConfirmEmail>().collect {
                onCodeChange(it.code)
                repository.links.consumeKept()
            }
        }
        // A link that is not of this screen's flow, opened while it is shown: the pending flow stays and this says why (D31, AC5).
        viewModelScope.launch {
            repository.links.notices.collect { mutableState.update { it.copy(showsLinkNotice = true) } }
        }
    }

    /** Keeps the digits of what was typed, pasted or autofilled, at most six. */
    fun onCodeChange(input: String) =
        mutableState.update { it.copy(code = VerificationCode.sanitize(input), codeError = null, showsLinkNotice = false) }

    fun verify() {
        val current = mutableState.value
        val code = VerificationCode.parse(current.code)
        if (!current.canVerify || code == null) return
        mutableState.update { it.copy(error = null, codeError = null, isSending = true) }
        viewModelScope.launch {
            try {
                // The saved session shows the new email on the signed-in screen, which then announces it (D27).
                repository.confirmEmailChange(code)
                navigator.popToRoot()
            } catch (error: AuthError) {
                fail(error)
            } finally {
                mutableState.update { it.copy(isSending = false) }
            }
        }
    }

    fun resend() {
        if (!mutableState.value.canResend) return
        mutableState.update { it.copy(error = null, codeError = null, isResending = true) }
        viewModelScope.launch {
            try {
                repository.resendEmailChange()
                startCountdown()
            } catch (error: AuthError) {
                fail(error)
            } finally {
                mutableState.update { it.copy(isResending = false) }
            }
        }
    }

    /** Drops the pending change on this device and goes back (D18); the old email keeps working. */
    fun back() {
        repository.cancelEmailChange()
        navigator.pop()
    }

    /** Also covers the system back button, which pops the entry without calling [cancel]. */
    override fun onCleared() = repository.cancelEmailChange()

    private fun fail(error: AuthError) {
        when (error) {
            AuthError.IncorrectCode, AuthError.CodeExpired -> mutableState.update { it.copy(codeError = error) }
            // The repository ended the session: the session state swaps the root back to Log in (D16, D19).
            AuthError.SessionExpired, AuthError.SignedOut -> Unit
            else -> mutableState.update { it.copy(error = error) }
        }
    }

    /** Ticks once a second, so the screen shows the time left; screen readers hear only the start and the end (D13). */
    private fun startCountdown() {
        mutableState.update { it.copy(resendSeconds = RESEND_SECONDS, countdownAnnouncement = CountdownAnnouncement.Started) }
        viewModelScope.launch {
            for (left in RESEND_SECONDS - 1 downTo 0) {
                delay(TICK_MILLIS)
                mutableState.update {
                    it.copy(
                        resendSeconds = left,
                        countdownAnnouncement = if (left == 0) CountdownAnnouncement.Ended else it.countdownAnnouncement,
                    )
                }
            }
        }
    }
}

private const val RESEND_SECONDS = 60
private const val TICK_MILLIS = 1_000L
