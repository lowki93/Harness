package com.harness.app.screens.login

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.app.Navigator
import com.harness.app.app.auth.AuthRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Email
import com.harness.app.core.model.SignOutReason
import com.harness.app.core.repository.AuthRepository
import com.harness.app.core.repository.UserRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** What the log-in screen reports; the text comes from `AuthErrorFormatter` (D52). */
internal enum class LogInError {
    MissingInput,
    IncorrectCredentials,
    TooManyAttempts,
    Unexpected,

    /** The session ended by itself (D58), not a failure of this screen. */
    SessionExpired,
}

internal data class LogInUiState(
    val email: String = "",
    val password: String = "",
    val error: LogInError? = null,
    val isSending: Boolean = false,
) {
    val canSubmit: Boolean get() = !isSending

    /** Never prints the typed password. */
    override fun toString(): String =
        "LogInUiState(email=$email, password=redacted, error=$error, isSending=$isSending)"
}

internal class LogInViewModel(
    private val authRepository: AuthRepository,
    private val userRepository: UserRepository,
    private val navigator: Navigator<AuthRoute>,
) : ViewModel() {

    private val mutableState = MutableStateFlow(LogInUiState())
    val state: StateFlow<LogInUiState> = mutableState.asStateFlow()

    init {
        // Shows why the session ended, once, when the screen first appears (D58).
        viewModelScope.launch {
            if (userRepository.consumeSignOutReason() == SignOutReason.SessionExpired) {
                mutableState.update { it.copy(error = LogInError.SessionExpired) }
            }
        }
    }

    fun onEmailChange(email: String) = mutableState.update { it.copy(email = email) }

    fun onPasswordChange(password: String) = mutableState.update { it.copy(password = password) }

    fun submit() {
        val current = mutableState.value
        if (!current.canSubmit) return
        // Log in only checks that something was typed; the sign-up password rule must not leak here (D32, D51).
        if (current.email.isBlank() || current.password.isEmpty()) {
            mutableState.update { it.copy(error = LogInError.MissingInput) }
            return
        }
        // No account can have a malformed email, so answer like the API would, without a request.
        val email = Email.parse(current.email)
        if (email == null) {
            mutableState.update { it.copy(error = LogInError.IncorrectCredentials) }
            return
        }
        mutableState.update { it.copy(error = null, isSending = true) }
        viewModelScope.launch {
            try {
                // The saved session changes the session state, which swaps the root (D59): no navigation here.
                authRepository.logIn(email, current.password)
            } catch (error: AuthError) {
                mutableState.update { it.copy(error = error.toLogInError()) }
            } finally {
                mutableState.update { it.copy(isSending = false) }
            }
        }
    }

    fun showSignUp() = navigator.push(AuthRoute.SignUp)
}

private fun AuthError.toLogInError(): LogInError = when (this) {
    AuthError.InvalidCredentials -> LogInError.IncorrectCredentials
    AuthError.TooManyAttempts -> LogInError.TooManyAttempts
    AuthError.InvalidInput -> LogInError.MissingInput
    else -> LogInError.Unexpected
}
