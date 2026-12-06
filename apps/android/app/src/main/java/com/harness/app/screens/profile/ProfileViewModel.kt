package com.harness.app.screens.profile

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.app.Navigator
import com.harness.app.app.main.AppRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.CredentialsError
import com.harness.app.core.model.FullName
import com.harness.app.core.model.Profile
import com.harness.app.core.model.Username
import com.harness.app.core.repository.UserRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * The Profile form (D12). [profile] is the last saved profile: it feeds the avatar and the "changed" check.
 * A blank field clears the value (AC6, AC10), so only a non-blank one is checked against its rule.
 */
internal data class ProfileUiState(
    val profile: Profile? = null,
    val username: String = "",
    val fullName: String = "",
    val isLoading: Boolean = true,
    val usernameError: CredentialsError? = null,
    val fullNameError: CredentialsError? = null,
    /** The server refused the username as taken or reserved; shown under that field until it is edited (AC2, AC4). */
    val isUsernameTaken: Boolean = false,
    /** Any other failure, shown in the banner. */
    val error: AuthError? = null,
    val isSubmitting: Boolean = false,
    internal val edited: Set<ProfileViewModel.Field> = emptySet(),
) {
    private val usernameRule: CredentialsError?
        get() = if (username.isNotBlank() && Username.parse(username) == null) CredentialsError.InvalidUsername else null
    private val fullNameRule: CredentialsError?
        get() = if (fullName.isNotBlank() && FullName.parse(fullName) == null) CredentialsError.InvalidFullName else null

    /** Something differs from what is saved, compared the way the API normalises it (AC7, AC12). */
    private val hasChanged: Boolean
        get() = profile != null &&
            (username.trim().lowercase() != profile.username.orEmpty() || fullName.trim() != profile.fullName.orEmpty())

    val canSave: Boolean get() = !isLoading && !isSubmitting && hasChanged

    private fun rule(field: ProfileViewModel.Field): CredentialsError? = when (field) {
        ProfileViewModel.Field.Username -> usernameRule
        ProfileViewModel.Field.FullName -> fullNameRule
    }

    private fun withError(field: ProfileViewModel.Field, error: CredentialsError?): ProfileUiState = when (field) {
        ProfileViewModel.Field.Username -> copy(usernameError = error)
        ProfileViewModel.Field.FullName -> copy(fullNameError = error)
    }

    /** Applies a changed [field]: it becomes edited, and a shown error goes away once the value is valid (ADR-0020). */
    internal fun changed(field: ProfileViewModel.Field, next: ProfileUiState): ProfileUiState {
        val updated = next.copy(edited = edited + field)
        return if (updated.rule(field) == null) updated.withError(field, null) else updated
    }

    internal fun blurred(field: ProfileViewModel.Field): ProfileUiState =
        if (field in edited) withError(field, rule(field)) else this

    internal fun withAllErrors(): ProfileUiState = copy(
        usernameError = usernameRule,
        fullNameError = fullNameRule,
        edited = ProfileViewModel.Field.entries.toSet(),
    )

    internal val isValid: Boolean get() = usernameRule == null && fullNameRule == null
}

internal class ProfileViewModel(
    private val repository: UserRepository,
    private val navigator: Navigator<AppRoute>,
) : ViewModel() {

    enum class Field { Username, FullName }

    private val mutableState = MutableStateFlow(ProfileUiState())
    val state: StateFlow<ProfileUiState> = mutableState.asStateFlow()

    init {
        viewModelScope.launch {
            try {
                val profile = repository.profile()
                mutableState.update {
                    it.copy(profile = profile, username = profile.username.orEmpty(), fullName = profile.fullName.orEmpty())
                }
            } catch (error: AuthError) {
                fail(error)
            } finally {
                mutableState.update { it.copy(isLoading = false) }
            }
        }
    }

    fun onUsernameChange(value: String) =
        mutableState.update { it.changed(Field.Username, it.copy(username = value, isUsernameTaken = false)) }

    fun onFullNameChange(value: String) = mutableState.update { it.changed(Field.FullName, it.copy(fullName = value)) }

    /** Called when [field] goes from focused to unfocused. */
    fun onFieldBlur(field: Field) = mutableState.update { it.blurred(field) }

    fun save() {
        val current = mutableState.value
        if (current.isSubmitting || !current.canSave) return
        // Keyboard submit on an invalid form shows every invalid field's error and sends nothing (AC13).
        if (!current.isValid) {
            mutableState.update { it.withAllErrors().copy(error = null) }
            return
        }
        mutableState.update { it.withAllErrors().copy(error = null, isUsernameTaken = false, isSubmitting = true) }
        viewModelScope.launch {
            try {
                repository.updateProfile(Username.parse(current.username), FullName.parse(current.fullName))
                // The Signed-in card reloads the saved profile when it shows again (AC27).
                navigator.pop()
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
            AuthError.UsernameTaken -> mutableState.update { it.copy(isUsernameTaken = true) }
            // The repository ended the session: the session state swaps the root back to Log in (D16, D19).
            AuthError.SessionExpired, AuthError.SignedOut -> Unit
            else -> mutableState.update { it.copy(error = error) }
        }
    }
}
