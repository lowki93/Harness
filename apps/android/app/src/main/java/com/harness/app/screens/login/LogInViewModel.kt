package com.harness.app.screens.login

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.app.Navigator
import com.harness.app.app.auth.AuthRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.CredentialsError
import com.harness.app.core.model.Email
import com.harness.app.core.model.SignOutReason
import com.harness.app.core.repository.AuthRepository
import com.harness.app.core.repository.UserRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

internal data class LogInUiState(
    val email: String = "",
    val password: String = "",
    /** Server or session failure, shown in the banner. */
    val error: AuthError? = null,
    /** Input problem found on the device; on Log in it only means something is missing, shown in the same banner. */
    val credentialsError: CredentialsError? = null,
    val isSending: Boolean = false,
) {
    val canSubmit: Boolean get() = !isSending

    /** Never prints the typed password. */
    override fun toString(): String =
        "LogInUiState(email=$email, password=redacted, error=$error, credentialsError=$credentialsError, isSending=$isSending)"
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
                mutableState.update { it.copy(error = AuthError.SessionExpired) }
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
            mutableState.update { it.copy(error = null, credentialsError = CredentialsError.MissingInput) }
            return
        }
        // No account can have a malformed email, so answer like the API would, without a request.
        val email = Email.parse(current.email)
        if (email == null) {
            mutableState.update { it.copy(error = AuthError.InvalidCredentials, credentialsError = null) }
            return
        }
        mutableState.update { it.copy(error = null, credentialsError = null, isSending = true) }
        viewModelScope.launch {
            try {
                // The saved session changes the session state, which swaps the root (D59): no navigation here.
                authRepository.logIn(email, current.password)
            } catch (error: AuthError) {
                mutableState.update { it.copy(error = error) }
            } finally {
                mutableState.update { it.copy(isSending = false) }
            }
        }
    }

    fun showSignUp() = navigator.push(AuthRoute.SignUp)
}
