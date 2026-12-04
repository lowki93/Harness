package com.harness.app.screens.forgotpassword

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.app.Navigator
import com.harness.app.app.auth.AuthRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.CredentialsError
import com.harness.app.core.model.Email
import com.harness.app.core.repository.AuthRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

internal data class ForgotPasswordUiState(
    val email: String = "",
    /** Shown under the email field once it was edited and left (D10, ADR-0020). */
    val emailError: CredentialsError? = null,
    /** Server or network failure, shown in the banner. */
    val error: AuthError? = null,
    val isSending: Boolean = false,
    internal val isEmailEdited: Boolean = false,
) {
    private val invalidEmail: CredentialsError?
        get() = when {
            email.isBlank() -> CredentialsError.MissingEmail
            Email.parse(email) == null -> CredentialsError.InvalidEmail
            else -> null
        }

    /** Send code stays disabled until the email is valid (D10). */
    val canSubmit: Boolean get() = !isSending && invalidEmail == null

    /** A shown error goes away as soon as the value is valid; an invalid change never adds one. */
    internal fun withEmail(email: String): ForgotPasswordUiState {
        val next = copy(email = email, isEmailEdited = true)
        return if (next.invalidEmail == null) next.copy(emailError = null) else next
    }

    internal fun blurred(): ForgotPasswordUiState = if (isEmailEdited) copy(emailError = invalidEmail) else this
}

internal class ForgotPasswordViewModel(
    private val repository: AuthRepository,
    private val navigator: Navigator<AuthRoute>,
) : ViewModel() {

    private val mutableState = MutableStateFlow(ForgotPasswordUiState(email = repository.resetEmailSuggestion))
    val state: StateFlow<ForgotPasswordUiState> = mutableState.asStateFlow()

    fun onEmailChange(email: String) = mutableState.update { it.withEmail(email) }

    /** Called when the email field goes from focused to unfocused. */
    fun onEmailBlur() = mutableState.update { it.blurred() }

    fun submit() {
        val current = mutableState.value
        val email = Email.parse(current.email)
        if (!current.canSubmit || email == null) return
        mutableState.update { it.copy(error = null, isSending = true) }
        viewModelScope.launch {
            try {
                // Every valid email moves on, known or not (D6); this screen gives way to Choose a new password.
                repository.requestPasswordReset(email)
                navigator.pop()
                navigator.push(AuthRoute.ResetPassword)
            } catch (error: AuthError) {
                mutableState.update { it.copy(error = error) }
            } finally {
                mutableState.update { it.copy(isSending = false) }
            }
        }
    }

    /** Sends nothing: drops the pending reset and shows Log in (AC12). */
    fun backToLogIn() {
        repository.dropPasswordReset()
        navigator.pop()
    }
}
