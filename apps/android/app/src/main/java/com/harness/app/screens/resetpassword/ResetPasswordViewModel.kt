package com.harness.app.screens.resetpassword

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.app.Navigator
import com.harness.app.app.auth.AuthLink
import com.harness.app.app.auth.AuthRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.AuthOutcome
import com.harness.app.core.model.CredentialsError
import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.repository.AuthRepository
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** The only two moments the resend countdown is announced to screen readers. */
internal enum class CountdownAnnouncement { Started, Ended }

internal data class ResetPasswordUiState(
    val email: String,
    val code: String = "",
    val password: String = "",
    /** `IncorrectCode` or `CodeExpired`, shown under the boxes (D12). */
    val codeError: AuthError? = null,
    /** Shown under the password field once it was edited and left. */
    val passwordError: CredentialsError? = null,
    /** Any other failure, shown in the banner. */
    val error: AuthError? = null,
    /** Reset password is in flight. */
    val isSending: Boolean = false,
    val isResending: Boolean = false,
    /** Seconds left before Resend code is available again; 0 when it is. */
    val resendSeconds: Int = 0,
    val countdownAnnouncement: CountdownAnnouncement? = null,
    /** A link of another flow was opened while this screen is shown: open it where the code was asked for, or type the code (D31). */
    val showsLinkNotice: Boolean = false,
    internal val isPasswordEdited: Boolean = false,
) {
    private val invalidPassword: CredentialsError? get() = if (Password.new(password) == null) CredentialsError.InvalidPassword else null

    /** Six digits and a password of 8 to 128 characters, nothing in flight; there is no auto-submit (D11). */
    val canSubmit: Boolean get() = !isSending && VerificationCode.parse(code) != null && invalidPassword == null

    val canResend: Boolean get() = !isSending && !isResending && resendSeconds == 0

    /** A shown error goes away as soon as the value is valid; an invalid change never adds one. */
    internal fun withPassword(password: String): ResetPasswordUiState {
        val next = copy(password = password, isPasswordEdited = true)
        return if (next.invalidPassword == null) next.copy(passwordError = null) else next
    }

    internal fun passwordBlurred(): ResetPasswordUiState = if (isPasswordEdited) copy(passwordError = invalidPassword) else this

    /** Never prints the typed code or password. */
    override fun toString(): String =
        "ResetPasswordUiState(email=$email, code=redacted, password=redacted, codeError=$codeError, " +
            "passwordError=$passwordError, error=$error, isSending=$isSending, isResending=$isResending, " +
            "resendSeconds=$resendSeconds, countdownAnnouncement=$countdownAnnouncement)"
}

internal class ResetPasswordViewModel(
    private val repository: AuthRepository,
    private val navigator: Navigator<AuthRoute>,
) : ViewModel() {

    private val mutableState = MutableStateFlow(ResetPasswordUiState(email = repository.pendingPasswordReset?.email.orEmpty()))
    val state: StateFlow<ResetPasswordUiState> = mutableState.asStateFlow()

    // A code was just requested to reach this screen, so Resend code waits 60 s from the start (D11).
    init {
        startCountdown()
        // A link of this flow sets the code, replacing the text, and never submits (D8, AC2, AC6).
        viewModelScope.launch {
            repository.links.keptLinks.filterIsInstance<AuthLink.ResetPassword>().collect {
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

    fun onPasswordChange(password: String) = mutableState.update { it.withPassword(password) }

    /** Called when the password field goes from focused to unfocused. */
    fun onPasswordBlur() = mutableState.update { it.passwordBlurred() }

    fun submit() {
        val current = mutableState.value
        val code = VerificationCode.parse(current.code)
        val password = Password.new(current.password)
        if (!current.canSubmit || code == null || password == null) return
        mutableState.update { it.copy(error = null, codeError = null, isSending = true) }
        viewModelScope.launch {
            try {
                when (repository.resetPassword(code, password)) {
                    // The saved session changes the session state, which swaps the root (D59): no navigation here.
                    AuthOutcome.SignedIn -> Unit
                    // A User with two-factor gets no session (D10): Log in shows "password changed" and asks for both factors.
                    AuthOutcome.PasswordChanged -> navigator.popToRoot()
                    is AuthOutcome.VerificationRequired, AuthOutcome.SecondFactorRequired -> Unit
                }
            } catch (error: AuthError) {
                fail(error)
            } finally {
                mutableState.update { it.copy(isSending = false) }
            }
        }
    }

    /** Asks for a new code for the same email; the repository replaces the token and the old code stops working. */
    fun resend() {
        val email = Email.parse(mutableState.value.email)
        if (!mutableState.value.canResend || email == null) return
        mutableState.update { it.copy(error = null, codeError = null, isResending = true) }
        viewModelScope.launch {
            try {
                repository.requestPasswordReset(email)
                startCountdown()
            } catch (error: AuthError) {
                fail(error)
            } finally {
                mutableState.update { it.copy(isResending = false) }
            }
        }
    }

    /** Sends nothing: drops the pending reset and shows Log in (AC12). */
    fun backToLogIn() {
        repository.dropPasswordReset()
        navigator.pop()
    }

    private fun fail(error: AuthError) {
        when (error) {
            AuthError.IncorrectCode, AuthError.CodeExpired -> mutableState.update { it.copy(codeError = error) }
            // No pending reset left (it was dropped): back to Log in.
            AuthError.SignedOut -> navigator.pop()
            else -> mutableState.update { it.copy(error = error) }
        }
    }

    /** Ticks once a second, so the screen shows the time left; screen readers hear only the start and the end. */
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
