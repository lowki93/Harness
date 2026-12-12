package com.harness.app.screens.checkemail

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.app.Navigator
import com.harness.app.app.auth.AuthLink
import com.harness.app.app.auth.AuthRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.repository.AuthRepository
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** The only two moments the resend countdown is announced to screen readers (AC9, D15). */
internal enum class CountdownAnnouncement { Started, Ended }

internal data class CheckEmailUiState(
    val email: String,
    val code: String = "",
    /** `IncorrectCode` or `CodeExpired`, shown under the boxes. */
    val codeError: AuthError? = null,
    /** Any other failure, shown in the banner. */
    val error: AuthError? = null,
    /** Verify is in flight. */
    val isSending: Boolean = false,
    val isResending: Boolean = false,
    /** Seconds left before Resend code is available again; 0 when it is. */
    val resendSeconds: Int = 0,
    val countdownAnnouncement: CountdownAnnouncement? = null,
    /** A link of another flow was opened while this screen is shown: open it where the code was asked for, or type the code (D31). */
    val showsLinkNotice: Boolean = false,
) {
    /** Six digits and nothing in flight; there is no auto-submit (AC4, ADR-0020). */
    val canVerify: Boolean get() = !isSending && VerificationCode.parse(code) != null

    val canResend: Boolean get() = !isSending && !isResending && resendSeconds == 0

    /** Never prints the typed code. */
    override fun toString(): String =
        "CheckEmailUiState(email=$email, code=redacted, codeError=$codeError, error=$error, isSending=$isSending, " +
            "isResending=$isResending, resendSeconds=$resendSeconds, countdownAnnouncement=$countdownAnnouncement)"
}

internal class CheckEmailViewModel(
    private val repository: AuthRepository,
    private val navigator: Navigator<AuthRoute>,
) : ViewModel() {

    private val mutableState = MutableStateFlow(CheckEmailUiState(email = repository.pendingVerification?.email.orEmpty()))
    val state: StateFlow<CheckEmailUiState> = mutableState.asStateFlow()

    // A code was just sent to reach this screen, so Resend code waits 60 s from the start (D11).
    init {
        startCountdown()
        // A link of this flow sets the code, replacing the text, and never verifies (D8, AC1, AC6).
        viewModelScope.launch {
            repository.links.keptLinks.filterIsInstance<AuthLink.VerifyEmail>().collect {
                onCodeChange(it.code)
                repository.links.consumeKept()
            }
        }
        // A link that is not of this screen's flow, opened while it is shown: the pending flow stays and this says why (D31, AC5).
        viewModelScope.launch {
            repository.links.notices.collect { mutableState.update { it.copy(showsLinkNotice = true) } }
        }
    }

    /** Keeps the digits of what was typed, pasted or autofilled, at most six (AC4, D18). */
    fun onCodeChange(input: String) =
        mutableState.update { it.copy(code = VerificationCode.sanitize(input), codeError = null, showsLinkNotice = false) }

    fun verify() {
        val current = mutableState.value
        val code = VerificationCode.parse(current.code)
        if (!current.canVerify || code == null) return
        mutableState.update { it.copy(error = null, codeError = null, isSending = true) }
        viewModelScope.launch {
            try {
                // The saved session changes the session state, which swaps the root (D59): no navigation here.
                repository.verify(code)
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
                repository.resendVerification()
                startCountdown()
            } catch (error: AuthError) {
                fail(error)
            } finally {
                mutableState.update { it.copy(isResending = false) }
            }
        }
    }

    /** Sends nothing: the pending verification stays in memory and a later log in replaces it. */
    fun backToLogIn() = navigator.pop()

    private fun fail(error: AuthError) {
        when (error) {
            AuthError.IncorrectCode, AuthError.CodeExpired -> mutableState.update { it.copy(codeError = error) }
            // A stale token: the repository dropped the pending verification, back to Log in (D25).
            AuthError.SignedOut -> navigator.pop()
            else -> mutableState.update { it.copy(error = error) }
        }
    }

    /** Ticks once a second, so the screen shows the time left; screen readers hear only the start and the end (D15). */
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
