package com.harness.app.screens.devices

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.app.Navigator
import com.harness.app.app.main.AppRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Device
import com.harness.app.core.repository.SessionRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * [devices] come from the API, this device first. [error] feeds the banner and leaves the list as it was;
 * [didLogOutOthers] is the status line announced after "Log out of all other devices".
 */
internal data class DevicesUiState(
    val devices: List<Device> = emptyList(),
    val isLoading: Boolean = true,
    /** A log out or a reload is in flight: further taps do nothing. */
    val isBusy: Boolean = false,
    val error: AuthError? = null,
    val isConfirmingLogOutOthers: Boolean = false,
    val didLogOutOthers: Boolean = false,
    /** The status line announced after one device's Log out; [LoggedOutDevice.name] is `null` for an unlabelled device. */
    val loggedOutDevice: LoggedOutDevice? = null,
) {
    /** The danger button shows only when there is another device to log out (AC6). */
    val hasOtherDevices: Boolean get() = devices.any { !it.isCurrent }
}

internal data class LoggedOutDevice(val name: String?)

internal class DevicesViewModel(
    private val repository: SessionRepository,
    private val navigator: Navigator<AppRoute>,
) : ViewModel() {

    private val mutableState = MutableStateFlow(DevicesUiState())
    val state: StateFlow<DevicesUiState> = mutableState.asStateFlow()

    init {
        viewModelScope.launch {
            val failure = reload()
            mutableState.update { it.copy(isLoading = false, error = failure) }
        }
    }

    /** One device's Log out has no dialog (D6): send, then reload the list. */
    fun logOut(id: String) {
        val device = LoggedOutDevice(mutableState.value.devices.firstOrNull { it.id == id }?.label)
        perform(announcesOthers = false, loggedOut = device) { repository.logOutDevice(id) }
    }

    fun requestLogOutOthers() = mutableState.update { it.copy(isConfirmingLogOutOthers = true) }

    fun dismissLogOutOthers() = mutableState.update { it.copy(isConfirmingLogOutOthers = false) }

    fun confirmLogOutOthers() {
        dismissLogOutOthers()
        perform(announcesOthers = true) { repository.logOutOtherDevices() }
    }

    fun back() = navigator.pop()

    private fun perform(announcesOthers: Boolean, loggedOut: LoggedOutDevice? = null, action: suspend () -> Unit) {
        if (mutableState.value.isBusy) return
        mutableState.update { it.copy(isBusy = true, error = null, didLogOutOthers = false, loggedOutDevice = null) }
        viewModelScope.launch {
            var succeeded = false
            val failure = try {
                action()
                reload().also { succeeded = it == null }
            } catch (error: AuthError) {
                error.shown()
            }
            mutableState.update {
                it.copy(
                    isBusy = false,
                    error = failure,
                    didLogOutOthers = announcesOthers && succeeded,
                    loggedOutDevice = loggedOut.takeIf { succeeded },
                )
            }
        }
    }

    /** Replaces the list; returns the failure to show, `null` on success or when the session ended. */
    private suspend fun reload(): AuthError? = try {
        val devices = repository.devices()
        mutableState.update { it.copy(devices = devices) }
        null
    } catch (error: AuthError) {
        error.shown()
    }

    /** The repository ended the session: the session state swaps the root to Log in, so no banner (AC11). */
    private fun AuthError.shown(): AuthError? = takeUnless { it == AuthError.SessionExpired || it == AuthError.SignedOut }
}
