package com.harness.app.screens.signup

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.app.Navigator
import com.harness.app.app.auth.AuthRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.AuthOutcome
import com.harness.app.core.model.CredentialsError
import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.repository.AuthRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

internal data class SignUpUiState(
    val email: String = "",
    val password: String = "",
    val confirmation: String = "",
    val emailError: CredentialsError? = null,
    val passwordError: CredentialsError? = null,
    val confirmationError: CredentialsError? = null,
    /** Server failure for the whole form, shown in the banner. */
    val error: AuthError? = null,
    val isSending: Boolean = false,
    internal val edited: Set<SignUpViewModel.Field> = emptySet(),
) {
    private val emailRule: CredentialsError? get() = if (Email.parse(email) == null) CredentialsError.InvalidEmail else null
    private val passwordRule: CredentialsError? get() = if (Password.new(password) == null) CredentialsError.InvalidPassword else null
    private val confirmationRule: CredentialsError? get() = if (password == confirmation) null else CredentialsError.PasswordsDiffer

    val canSubmit: Boolean
        get() = !isSending && emailRule == null && passwordRule == null && confirmationRule == null

    private fun rule(field: SignUpViewModel.Field): CredentialsError? = when (field) {
        SignUpViewModel.Field.Email -> emailRule
        SignUpViewModel.Field.Password -> passwordRule
        SignUpViewModel.Field.Confirmation -> confirmationRule
    }

    private fun withError(field: SignUpViewModel.Field, error: CredentialsError?): SignUpUiState = when (field) {
        SignUpViewModel.Field.Email -> copy(emailError = error)
        SignUpViewModel.Field.Password -> copy(passwordError = error)
        SignUpViewModel.Field.Confirmation -> copy(confirmationError = error)
    }

    /** Applies a changed [field]: it becomes edited, and a shown error goes away once the value is valid. */
    internal fun changed(field: SignUpViewModel.Field, next: SignUpUiState): SignUpUiState {
        val updated = next.copy(edited = edited + field)
        return if (updated.rule(field) == null) updated.withError(field, null) else updated
    }

    internal fun blurred(field: SignUpViewModel.Field): SignUpUiState {
        var next = if (field in edited) withError(field, rule(field)) else this
        // The confirmation is compared with the password: refresh its error when the password is left (D6).
        if (field == SignUpViewModel.Field.Password && SignUpViewModel.Field.Confirmation in edited) {
            next = next.withError(SignUpViewModel.Field.Confirmation, next.confirmationRule)
        }
        return next
    }

    internal fun withAllErrors(): SignUpUiState = copy(
        emailError = emailRule,
        passwordError = passwordRule,
        confirmationError = confirmationRule,
        edited = SignUpViewModel.Field.entries.toSet(),
    )

    /** Never prints the typed password or its confirmation. */
    override fun toString(): String =
        "SignUpUiState(email=$email, password=redacted, confirmation=redacted, emailError=$emailError, " +
            "passwordError=$passwordError, confirmationError=$confirmationError, error=$error, isSending=$isSending)"
}

internal class SignUpViewModel(
    private val repository: AuthRepository,
    private val navigator: Navigator<AuthRoute>,
) : ViewModel() {

    private val mutableState = MutableStateFlow(SignUpUiState())
    val state: StateFlow<SignUpUiState> = mutableState.asStateFlow()

    enum class Field { Email, Password, Confirmation }

    fun onEmailChange(email: String) = mutableState.update { it.changed(Field.Email, it.copy(email = email)) }

    fun onPasswordChange(password: String) = mutableState.update { it.changed(Field.Password, it.copy(password = password)) }

    fun onConfirmationChange(confirmation: String) =
        mutableState.update { it.changed(Field.Confirmation, it.copy(confirmation = confirmation)) }

    /** Called when [field] goes from focused to unfocused. */
    fun onFieldBlur(field: Field) = mutableState.update { it.blurred(field) }

    fun submit() {
        val current = mutableState.value
        if (current.isSending) return
        // Keyboard submit on an invalid form shows every invalid field's error and sends nothing (D7).
        val email = Email.parse(current.email)
        val password = Password.new(current.password)
        if (!current.canSubmit || email == null || password == null) {
            mutableState.update { it.withAllErrors().copy(error = null) }
            return
        }
        mutableState.update { it.withAllErrors().copy(error = null, isSending = true) }
        viewModelScope.launch {
            try {
                // A saved session changes the session state, which swaps the root (D59): no navigation then.
                when (repository.signUp(email, password)) {
                    AuthOutcome.SignedIn -> Unit
                    is AuthOutcome.VerificationRequired -> showCheckEmail()
                    // Sign up never answers these: only log in and the password reset do.
                    AuthOutcome.SecondFactorRequired, AuthOutcome.PasswordChanged -> Unit
                }
            } catch (error: AuthError) {
                mutableState.update { it.copy(error = error) }
            } finally {
                mutableState.update { it.copy(isSending = false) }
            }
        }
    }

    fun showLogIn() = navigator.pop()

    /** Replaces Sign up, so going back from the code screen lands on Log in (AC19, D26). */
    private fun showCheckEmail() {
        navigator.pop()
        navigator.push(AuthRoute.CheckEmail)
    }
}
