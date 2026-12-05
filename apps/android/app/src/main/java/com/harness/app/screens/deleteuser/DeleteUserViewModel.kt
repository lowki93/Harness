package com.harness.app.screens.deleteuser

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.app.Navigator
import com.harness.app.app.main.AppRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.repository.UserRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

internal data class DeleteUserUiState(
    val currentPassword: String = "",
    /** The server rejected the current password; shown under that field until it is edited (AC9). */
    val isCurrentPasswordIncorrect: Boolean = false,
    /** Any other failure, shown in the banner. */
    val error: AuthError? = null,
    val isSubmitting: Boolean = false,
) {
    /** The only rule: something was typed (AC3). */
    val canSubmit: Boolean get() = !isSubmitting && currentPassword.isNotEmpty()

    /** Never prints the typed password. */
    override fun toString(): String =
        "DeleteUserUiState(currentPassword=redacted, isCurrentPasswordIncorrect=$isCurrentPasswordIncorrect, " +
            "error=$error, isSubmitting=$isSubmitting)"
}

internal class DeleteUserViewModel(
    private val repository: UserRepository,
    private val navigator: Navigator<AppRoute>,
) : ViewModel() {

    private val mutableState = MutableStateFlow(DeleteUserUiState())
    val state: StateFlow<DeleteUserUiState> = mutableState.asStateFlow()

    fun onCurrentPasswordChange(value: String) =
        mutableState.update { it.copy(currentPassword = value, isCurrentPasswordIncorrect = false) }

    /** On success the repository ends the session and the session state swaps the root to Log in: no navigation here (D6). */
    fun submit() {
        val current = mutableState.value
        if (!current.canSubmit) return
        mutableState.update { it.copy(error = null, isCurrentPasswordIncorrect = false, isSubmitting = true) }
        viewModelScope.launch {
            try {
                repository.deleteUser(current.currentPassword)
            } catch (error: AuthError) {
                fail(error)
            } finally {
                mutableState.update { it.copy(isSubmitting = false) }
            }
        }
    }

    fun cancel() = navigator.pop()

    private fun fail(error: AuthError) {
        when (error) {
            AuthError.IncorrectPassword -> mutableState.update { it.copy(isCurrentPasswordIncorrect = true) }
            // The repository ended the session: the session state swaps the root back to Log in (D8).
            AuthError.SessionExpired, AuthError.SignedOut -> Unit
            else -> mutableState.update { it.copy(error = error) }
        }
    }
}
