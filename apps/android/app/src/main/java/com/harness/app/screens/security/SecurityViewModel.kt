package com.harness.app.screens.security

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.app.Navigator
import com.harness.app.app.main.AppRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.TwoFactorStatus
import com.harness.app.core.repository.PasskeyRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

internal data class SecurityUiState(
    /** Whether two-factor is on and with how many passkeys; `null` until loaded, or when it could not be. */
    val twoFactor: TwoFactorStatus? = null,
    /** The status is being read: the row shows the placeholder. */
    val isLoading: Boolean = true,
    /** The status could not be read: the row says so and the rest of the screen still works. */
    val loadFailed: Boolean = false,
)

/**
 * Sign-in & security: the entry to Change email, Change password, Devices and Delete account, and a read-only two-factor row.
 * The app only shows the status; passkeys are added and removed on the web (D18).
 */
internal class SecurityViewModel(
    private val repository: PasskeyRepository,
    private val navigator: Navigator<AppRoute>,
) : ViewModel() {

    private val mutableState = MutableStateFlow(SecurityUiState())
    val state: StateFlow<SecurityUiState> = mutableState.asStateFlow()

    init {
        viewModelScope.launch {
            try {
                val status = repository.twoFactorStatus()
                mutableState.update { it.copy(twoFactor = status, isLoading = false, loadFailed = false) }
            } catch (error: AuthError) {
                // A rejected session is ended by the repository and swaps the root; anything else leaves the row unavailable.
                mutableState.update { it.copy(isLoading = false, loadFailed = true) }
            }
        }
    }

    fun changeEmail() = navigator.push(AppRoute.ChangeEmail)

    fun changePassword() = navigator.push(AppRoute.ChangePassword)

    fun devices() = navigator.push(AppRoute.Devices)

    fun deleteUser() = navigator.push(AppRoute.DeleteUser)

    fun back() = navigator.pop()
}
