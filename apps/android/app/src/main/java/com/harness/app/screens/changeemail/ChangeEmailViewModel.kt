package com.harness.app.screens.changeemail

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.app.Navigator
import com.harness.app.app.main.AppRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.CredentialsError
import com.harness.app.core.model.Email
import com.harness.app.core.repository.UserRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

internal data class ChangeEmailUiState(
    val email: String = "",
    val password: String = "",
    val emailError: CredentialsError? = null,
    val passwordError: CredentialsError? = null,
    /** `EmailUnchanged` or `EmailTaken`, shown under the email field until it is edited (AC12, AC13). */
    val emailServerError: AuthError? = null,
    /** The server rejected the password; shown under that field until it is edited (AC6). */
    val isPasswordIncorrect: Boolean = false,
    /** Any other failure, shown in the banner. */
    val error: AuthError? = null,
    val isSubmitting: Boolean = false,
    internal val edited: Set<ChangeEmailViewModel.Field> = emptySet(),
) {
    private val emailRule: CredentialsError? get() = if (Email.parse(email) == null) CredentialsError.InvalidEmail else null
    private val passwordRule: CredentialsError? get() = if (password.isEmpty()) CredentialsError.MissingPassword else null

    val canSubmit: Boolean get() = !isSubmitting && emailRule == null && passwordRule == null

    private fun rule(field: ChangeEmailViewModel.Field): CredentialsError? = when (field) {
        ChangeEmailViewModel.Field.Email -> emailRule
        ChangeEmailViewModel.Field.Password -> passwordRule
    }

    private fun withError(field: ChangeEmailViewModel.Field, error: CredentialsError?): ChangeEmailUiState = when (field) {
        ChangeEmailViewModel.Field.Email -> copy(emailError = error)
        ChangeEmailViewModel.Field.Password -> copy(passwordError = error)
    }

    /** Applies a changed [field]: it becomes edited, and a shown error goes away once the value is valid (ADR-0020). */
    internal fun changed(field: ChangeEmailViewModel.Field, next: ChangeEmailUiState): ChangeEmailUiState {
        val updated = next.copy(edited = edited + field)
        return if (updated.rule(field) == null) updated.withError(field, null) else updated
    }

    internal fun blurred(field: ChangeEmailViewModel.Field): ChangeEmailUiState =
        if (field in edited) withError(field, rule(field)) else this

    internal fun withAllErrors(): ChangeEmailUiState = copy(
        emailError = emailRule,
        passwordError = passwordRule,
        edited = ChangeEmailViewModel.Field.entries.toSet(),
    )

    /** Never prints the typed password. */
    override fun toString(): String =
        "ChangeEmailUiState(email=$email, password=redacted, emailError=$emailError, passwordError=$passwordError, " +
            "emailServerError=$emailServerError, isPasswordIncorrect=$isPasswordIncorrect, error=$error, isSubmitting=$isSubmitting)"
}

internal class ChangeEmailViewModel(
    private val repository: UserRepository,
    private val navigator: Navigator<AppRoute>,
) : ViewModel() {

    private val mutableState = MutableStateFlow(ChangeEmailUiState())
    val state: StateFlow<ChangeEmailUiState> = mutableState.asStateFlow()

    enum class Field { Email, Password }

    fun onEmailChange(value: String) =
        mutableState.update { it.changed(Field.Email, it.copy(email = value, emailServerError = null)) }

    fun onPasswordChange(value: String) =
        mutableState.update { it.changed(Field.Password, it.copy(password = value, isPasswordIncorrect = false)) }

    /** Called when [field] goes from focused to unfocused. */
    fun onFieldBlur(field: Field) = mutableState.update { it.blurred(field) }

    fun submit() {
        val current = mutableState.value
        if (current.isSubmitting) return
        val email = Email.parse(current.email)
        // Keyboard submit on an invalid form shows every invalid field's error and sends nothing.
        if (!current.canSubmit || email == null) {
            mutableState.update { it.withAllErrors().copy(error = null) }
            return
        }
        mutableState.update {
            it.withAllErrors().copy(error = null, emailServerError = null, isPasswordIncorrect = false, isSubmitting = true)
        }
        viewModelScope.launch {
            try {
                repository.requestEmailChange(email, current.password)
                showConfirmEmail()
            } catch (error: AuthError) {
                fail(error)
            } finally {
                mutableState.update { it.copy(isSubmitting = false) }
            }
        }
    }

    fun cancel() = navigator.pop()

    /** Replaces this form, so going back from the code screen lands on the signed-in screen (D18). */
    private fun showConfirmEmail() {
        navigator.pop()
        navigator.push(AppRoute.ConfirmEmail)
    }

    private fun fail(error: AuthError) {
        when (error) {
            AuthError.EmailUnchanged, AuthError.EmailTaken -> mutableState.update { it.copy(emailServerError = error) }
            AuthError.IncorrectPassword -> mutableState.update { it.copy(isPasswordIncorrect = true) }
            // The repository ended the session: the session state swaps the root back to Log in (D16, D19).
            AuthError.SessionExpired, AuthError.SignedOut -> Unit
            else -> mutableState.update { it.copy(error = error) }
        }
    }
}
