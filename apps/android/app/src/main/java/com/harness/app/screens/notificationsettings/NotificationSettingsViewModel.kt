package com.harness.app.screens.notificationsettings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.app.Navigator
import com.harness.app.app.main.AppRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.NotificationChannel
import com.harness.app.core.model.NotificationSettings
import com.harness.app.core.model.NotificationType
import com.harness.app.core.repository.NotificationRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * [settings] is `null` until the matrix is read (or when that failed). [isSaving] locks every switch while one flip is
 * being saved, so a late answer never overwrites a newer flip. [error] feeds the banner (D18, AC17).
 */
internal data class NotificationSettingsUiState(
    val settings: NotificationSettings? = null,
    val isLoading: Boolean = true,
    val isSaving: Boolean = false,
    val error: AuthError? = null,
)

internal class NotificationSettingsViewModel(
    private val repository: NotificationRepository,
    private val navigator: Navigator<AppRoute>,
) : ViewModel() {

    private val mutableState = MutableStateFlow(NotificationSettingsUiState())
    val state: StateFlow<NotificationSettingsUiState> = mutableState.asStateFlow()

    init {
        viewModelScope.launch {
            try {
                val settings = repository.settings()
                mutableState.update { it.copy(settings = settings, isLoading = false) }
            } catch (error: AuthError) {
                mutableState.update { it.copy(isLoading = false, error = error.shown()) }
            }
        }
    }

    fun back() = navigator.pop()

    /** Saves at once: the new value shows immediately, and goes back with an error if the save fails (D18, AC15, AC17). */
    fun set(type: NotificationType, channel: NotificationChannel, enabled: Boolean) {
        val current = mutableState.value
        val before = current.settings ?: return
        if (current.isSaving) return
        val after = before.with(type, channel, enabled)
        mutableState.update { it.copy(settings = after, isSaving = true, error = null) }
        viewModelScope.launch {
            try {
                val saved = repository.updateSettings(after)
                mutableState.update { it.copy(settings = saved, isSaving = false) }
            } catch (error: AuthError) {
                mutableState.update { it.copy(settings = before, isSaving = false, error = error.shown()) }
            }
        }
    }

    /** The repository ended the session: the session state swaps the root to Log in, so no banner. */
    private fun AuthError.shown(): AuthError? = takeUnless { it == AuthError.SessionExpired || it == AuthError.SignedOut }
}
