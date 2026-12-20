package com.harness.app.screens.secondfactor

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.app.Navigator
import com.harness.app.app.auth.AuthLink
import com.harness.app.app.auth.AuthRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.repository.AuthRepository
import com.harness.app.core.services.browser.BrowserLauncher
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

internal enum class SecondFactorStep {
    /** "Use passkey" or "Send a code by email". */
    Choice,

    /** The emailed code is typed here. */
    EmailCode,
}

internal data class SecondFactorUiState(
    val step: SecondFactorStep = SecondFactorStep.Choice,
    /** The six digits typed, pasted or autofilled. */
    val code: String = "",
    /** Wrong code, shown under the boxes. */
    val codeError: AuthError? = null,
    /** Everything else (passkey refused, no browser, too many sends, network), shown in the banner. */
    val error: AuthError? = null,
    /** A passkey exchange or an email request is running. */
    val isWorking: Boolean = false,
) {
    /** Verify never submits by itself: it needs a tap, with exactly six digits. */
    val canVerify: Boolean get() = !isWorking && VerificationCode.parse(code) != null

    /** Never prints the typed code. */
    override fun toString(): String =
        "SecondFactorUiState(step=$step, code=redacted, codeError=$codeError, error=$error, isWorking=$isWorking)"
}

/**
 * The step after the password for a User with two-factor: the passkey in the browser, or a code sent by email (D14, D26).
 * The step lives in [AuthRepository], in memory only; nothing here keeps or prints the token, a handoff code or an emailed code.
 */
internal class SecondFactorViewModel(
    private val repository: AuthRepository,
    private val browser: BrowserLauncher,
    private val navigator: Navigator<AuthRoute>,
) : ViewModel() {

    private val mutableState = MutableStateFlow(SecondFactorUiState())
    val state: StateFlow<SecondFactorUiState> = mutableState.asStateFlow()

    init {
        // Without a pending step (the app was relaunched) there is nothing to finish: back to Log in.
        if (!repository.hasPendingSecondFactor) navigator.popToRoot()
        // The browser handed the app back: exchange the code it carries, then forget it (AC6, AC11). A failure keeps the step (AC8).
        viewModelScope.launch {
            repository.links.keptLinks.filterIsInstance<AuthLink.SecondFactorHandoff>().collect {
                repository.links.consumeKept()
                perform { repository.completePasskey(it.code) }
            }
        }
    }

    /**
     * Checks the step is alive, then opens the web passkey page in the browser. The result comes back as a `harness://second-factor?code=…` link, which the exchange above
     * handles; cancelling in the browser gives the app no signal, so the step stays and the User can try again or use the email code (AC8).
     */
    fun usePasskey() {
        if (mutableState.value.isWorking) return
        viewModelScope.launch {
            // An expired step would open a dead page: ask first, and go back to Log in with the notice when it is gone (AC9, AC10).
            if (!perform { repository.checkSecondFactor() }) return@launch
            val url = repository.passkeyUrl()
            when {
                url == null -> navigator.popToRoot()
                !browser.open(url) -> mutableState.update { it.copy(error = AuthError.PasskeyRejected) }
            }
        }
    }

    /** Emails the code, then shows the field for it. */
    fun showEmailCode() {
        if (mutableState.value.isWorking) return
        viewModelScope.launch {
            if (perform { repository.sendSecondFactorEmailCode() }) mutableState.update { it.copy(step = SecondFactorStep.EmailCode) }
        }
    }

    fun resend() {
        if (mutableState.value.isWorking) return
        viewModelScope.launch { perform { repository.sendSecondFactorEmailCode() } }
    }

    /** Keeps the digits of what was typed, pasted or autofilled, at most six; a shown code error goes as soon as the code is edited. */
    fun onCodeChange(input: String) =
        mutableState.update { it.copy(code = VerificationCode.sanitize(input), codeError = null) }

    fun verify() {
        val code = VerificationCode.parse(mutableState.value.code)
        if (!mutableState.value.canVerify || code == null) return
        // The saved session changes the session state, which swaps the root (D59): no navigation then.
        viewModelScope.launch { perform { repository.verifySecondFactorEmailCode(code) } }
    }

    /** Back to the two choices, without ending the step. */
    fun showChoice() = mutableState.update { it.copy(step = SecondFactorStep.Choice, code = "", error = null, codeError = null) }

    /** Ends the step; Log in sits at the bottom of the stack. */
    fun showLogIn() {
        repository.dropSecondFactor()
        navigator.popToRoot()
    }

    /** Runs [action] with the working flag; `true` when it succeeded. */
    private suspend fun perform(action: suspend () -> Unit): Boolean {
        mutableState.update { it.copy(error = null, codeError = null, isWorking = true) }
        return try {
            action()
            true
        } catch (error: AuthError) {
            fail(error)
            false
        } finally {
            mutableState.update { it.copy(isWorking = false) }
        }
    }

    private fun fail(error: AuthError) {
        when (error) {
            AuthError.IncorrectCode -> mutableState.update { it.copy(codeError = error) }
            // An expired step, or one that is gone: the password is asked again, Log in says why (AC9, AC10).
            AuthError.CodeExpired, AuthError.SignedOut -> navigator.popToRoot()
            else -> mutableState.update { it.copy(error = error) }
        }
    }
}
