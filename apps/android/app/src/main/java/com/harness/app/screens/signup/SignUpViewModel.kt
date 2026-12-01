package com.harness.app.screens.signup

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.app.Navigator
import com.harness.app.app.auth.AuthRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.repository.AuthRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** What the sign-up screen reports, per field or for the whole form; the text comes from `AuthErrorFormatter` (D52). */
internal enum class SignUpError { InvalidEmail, InvalidPassword, InvalidInput, PasswordsDiffer, EmailTaken, TooManyAttempts, Unexpected }

internal data class SignUpUiState(
    val email: String = "",
    val password: String = "",
    val confirmation: String = "",
    val emailError: SignUpError? = null,
    val passwordError: SignUpError? = null,
    val confirmationError: SignUpError? = null,
    val message: SignUpError? = null,
    val isSending: Boolean = false,
) {
    val canSubmit: Boolean get() = !isSending

    /** Never prints the typed password or its confirmation. */
    override fun toString(): String =
        "SignUpUiState(email=$email, password=redacted, confirmation=redacted, emailError=$emailError, " +
            "passwordError=$passwordError, confirmationError=$confirmationError, message=$message, isSending=$isSending)"
}

internal class SignUpViewModel(
    private val repository: AuthRepository,
    private val navigator: Navigator<AuthRoute>,
) : ViewModel() {

    private val mutableState = MutableStateFlow(SignUpUiState())
    val state: StateFlow<SignUpUiState> = mutableState.asStateFlow()

    fun onEmailChange(email: String) = mutableState.update { it.copy(email = email) }

    fun onPasswordChange(password: String) = mutableState.update { it.copy(password = password) }

    fun onConfirmationChange(confirmation: String) = mutableState.update { it.copy(confirmation = confirmation) }

    fun submit() {
        val current = mutableState.value
        if (!current.canSubmit) return
        val email = Email.parse(current.email)
        val password = Password.new(current.password)
        val passwordsMatch = current.password == current.confirmation
        mutableState.update {
            it.copy(
                emailError = if (email == null) SignUpError.InvalidEmail else null,
                passwordError = if (password == null) SignUpError.InvalidPassword else null,
                confirmationError = if (passwordsMatch) null else SignUpError.PasswordsDiffer,
                message = null,
            )
        }
        if (email == null || password == null || !passwordsMatch) return

        mutableState.update { it.copy(isSending = true) }
        viewModelScope.launch {
            try {
                // The saved session changes the session state, which swaps the root (D59): no navigation here.
                repository.signUp(email, password)
            } catch (error: AuthError) {
                mutableState.update { it.copy(message = error.toSignUpError()) }
            } finally {
                mutableState.update { it.copy(isSending = false) }
            }
        }
    }

    fun showLogIn() = navigator.pop()
}

private fun AuthError.toSignUpError(): SignUpError = when (this) {
    AuthError.InvalidInput -> SignUpError.InvalidInput
    AuthError.EmailTaken -> SignUpError.EmailTaken
    AuthError.TooManyAttempts -> SignUpError.TooManyAttempts
    else -> SignUpError.Unexpected
}
