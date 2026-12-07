package com.harness.app.screens.changepassword

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.app.Navigator
import com.harness.app.app.main.AppRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.CredentialsError
import com.harness.app.core.model.Password
import com.harness.app.core.repository.UserRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

internal data class ChangePasswordUiState(
    val currentPassword: String = "",
    val newPassword: String = "",
    val confirmation: String = "",
    val currentPasswordError: CredentialsError? = null,
    val newPasswordError: CredentialsError? = null,
    val confirmationError: CredentialsError? = null,
    /** The server rejected the current password; shown under that field until it is edited (AC6). */
    val isCurrentPasswordIncorrect: Boolean = false,
    /** Any other failure, shown in the banner. */
    val error: AuthError? = null,
    val isSubmitting: Boolean = false,
    internal val edited: Set<ChangePasswordViewModel.Field> = emptySet(),
) {
    private val currentRule: CredentialsError? get() = if (currentPassword.isEmpty()) CredentialsError.MissingPassword else null
    private val newRule: CredentialsError? get() = if (Password.new(newPassword) == null) CredentialsError.InvalidPassword else null
    private val confirmationRule: CredentialsError? get() = if (newPassword == confirmation) null else CredentialsError.PasswordsDiffer

    val canSubmit: Boolean get() = !isSubmitting && currentRule == null && newRule == null && confirmationRule == null

    private fun rule(field: ChangePasswordViewModel.Field): CredentialsError? = when (field) {
        ChangePasswordViewModel.Field.Current -> currentRule
        ChangePasswordViewModel.Field.New -> newRule
        ChangePasswordViewModel.Field.Confirmation -> confirmationRule
    }

    private fun withError(field: ChangePasswordViewModel.Field, error: CredentialsError?): ChangePasswordUiState = when (field) {
        ChangePasswordViewModel.Field.Current -> copy(currentPasswordError = error)
        ChangePasswordViewModel.Field.New -> copy(newPasswordError = error)
        ChangePasswordViewModel.Field.Confirmation -> copy(confirmationError = error)
    }

    /** Applies a changed [field]: it becomes edited, and a shown error goes away once the value is valid (ADR-0020). */
    internal fun changed(field: ChangePasswordViewModel.Field, next: ChangePasswordUiState): ChangePasswordUiState {
        val updated = next.copy(edited = edited + field)
        return if (updated.rule(field) == null) updated.withError(field, null) else updated
    }

    internal fun blurred(field: ChangePasswordViewModel.Field): ChangePasswordUiState {
        var next = if (field in edited) withError(field, rule(field)) else this
        // The confirmation is compared with the new password: refresh its error when the password is left.
        if (field == ChangePasswordViewModel.Field.New && ChangePasswordViewModel.Field.Confirmation in edited) {
            next = next.withError(ChangePasswordViewModel.Field.Confirmation, next.confirmationRule)
        }
        return next
    }

    internal fun withAllErrors(): ChangePasswordUiState = copy(
        currentPasswordError = currentRule,
        newPasswordError = newRule,
        confirmationError = confirmationRule,
        edited = ChangePasswordViewModel.Field.entries.toSet(),
    )

    /** Never prints a typed password. */
    override fun toString(): String =
        "ChangePasswordUiState(currentPassword=redacted, newPassword=redacted, confirmation=redacted, " +
            "currentPasswordError=$currentPasswordError, newPasswordError=$newPasswordError, " +
            "confirmationError=$confirmationError, isCurrentPasswordIncorrect=$isCurrentPasswordIncorrect, " +
            "error=$error, isSubmitting=$isSubmitting)"
}

internal class ChangePasswordViewModel(
    private val repository: UserRepository,
    private val navigator: Navigator<AppRoute>,
) : ViewModel() {

    private val mutableState = MutableStateFlow(ChangePasswordUiState())
    val state: StateFlow<ChangePasswordUiState> = mutableState.asStateFlow()

    enum class Field { Current, New, Confirmation }

    fun onCurrentPasswordChange(value: String) =
        mutableState.update { it.changed(Field.Current, it.copy(currentPassword = value, isCurrentPasswordIncorrect = false)) }

    fun onNewPasswordChange(value: String) = mutableState.update { it.changed(Field.New, it.copy(newPassword = value)) }

    fun onConfirmationChange(value: String) = mutableState.update { it.changed(Field.Confirmation, it.copy(confirmation = value)) }

    /** Called when [field] goes from focused to unfocused. */
    fun onFieldBlur(field: Field) = mutableState.update { it.blurred(field) }

    fun submit() {
        val current = mutableState.value
        if (current.isSubmitting) return
        val newPassword = Password.new(current.newPassword)
        // Keyboard submit on an invalid form shows every invalid field's error and sends nothing.
        if (!current.canSubmit || newPassword == null) {
            mutableState.update { it.withAllErrors().copy(error = null) }
            return
        }
        mutableState.update { it.withAllErrors().copy(error = null, isCurrentPasswordIncorrect = false, isSubmitting = true) }
        viewModelScope.launch {
            try {
                repository.changePassword(current.currentPassword, newPassword)
                navigator.popToRoot()
            } catch (error: AuthError) {
                fail(error)
            } finally {
                mutableState.update { it.copy(isSubmitting = false) }
            }
        }
    }

    fun back() = navigator.pop()

    private fun fail(error: AuthError) {
        when (error) {
            AuthError.IncorrectPassword -> mutableState.update { it.copy(isCurrentPasswordIncorrect = true) }
            // The repository ended the session: the session state swaps the root back to Log in (D16, D19).
            AuthError.SessionExpired, AuthError.SignedOut -> Unit
            else -> mutableState.update { it.copy(error = error) }
        }
    }
}
