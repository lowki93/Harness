package com.harness.app.screens.signedin

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.app.Navigator
import com.harness.app.app.main.AppRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.ChangeStatus
import com.harness.app.core.model.Profile
import com.harness.app.core.model.SessionState
import com.harness.app.core.model.User
import com.harness.app.core.repository.AuthRepository
import com.harness.app.core.repository.UserRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * [profile] is what the profile store holds (D22): `null` until a read, a save or a stream event writes it, and the
 * card then shows its loading variant with the [email] alone (D24, AC18). [loadFailed] is set when the first read
 * failed with nothing stored: the card then falls back to the plain email card instead of loading for ever (AC17).
 * [status] is the last change that succeeded, announced under the card (D27).
 */
internal data class SignedInUiState(
    val email: String,
    val profile: Profile? = null,
    val isLoggingOut: Boolean = false,
    val status: ChangeStatus? = null,
    val loadFailed: Boolean = false,
    /** A code link matched no pending flow here: open it where the code was asked for, or type the code (D9). */
    val showsLinkNotice: Boolean = false,
) {
    val isLoading: Boolean get() = profile == null && !loadFailed
}

internal class SignedInViewModel(
    user: User,
    private val authRepository: AuthRepository,
    private val userRepository: UserRepository,
    private val navigator: Navigator<AppRoute>,
) : ViewModel() {

    private val mutableState = MutableStateFlow(SignedInUiState(email = user.email))
    val state: StateFlow<SignedInUiState> = mutableState.asStateFlow()

    // The store is the one source of the card: another device's change shows with no action (D22, AC1-AC3).
    // A confirmed email change saves a new session state: follow it, since this model outlives the screens above it (D27).
    init {
        viewModelScope.launch {
            userRepository.profileStates().collect { profile -> mutableState.update { it.copy(profile = profile) } }
        }
        viewModelScope.launch {
            merge(authRepository.unmatchedLinks, userRepository.unmatchedLinks).collect {
                navigator.popToRoot()
                mutableState.update { it.copy(showsLinkNotice = true) }
            }
        }
        viewModelScope.launch {
            userRepository.sessionStates().collect { sessionState ->
                if (sessionState is SessionState.SignedIn) {
                    mutableState.update { it.copy(email = sessionState.user.email, profile = it.profile?.copy(email = sessionState.user.email)) }
                }
            }
        }
    }

    fun security() = open(AppRoute.Security)

    fun devices() = open(AppRoute.Devices)

    fun editProfile() = open(AppRoute.Profile)

    /**
     * Called each time the screen shows: reads the one-shot status a change screen left (D27) and asks for the profile
     * unless the stream is live, where the next event does it (AC7). A failed read keeps the card as it was, or
     * falls back to the email card when nothing was ever loaded (AC17).
     */
    fun onShown() {
        viewModelScope.launch {
            userRepository.consumeChangeStatus()?.let { status -> mutableState.update { it.copy(status = status) } }
        }
        viewModelScope.launch {
            try {
                userRepository.refreshProfileUnlessLive()
            } catch (error: AuthError) {
                // An ended session swaps the root; any other failure keeps the last card, or shows the email alone.
                mutableState.update { it.copy(loadFailed = it.profile == null) }
            }
        }
    }

    private fun open(route: AppRoute) {
        mutableState.update { it.copy(status = null, showsLinkNotice = false) }
        navigator.push(route)
    }

    /**
     * The repository always clears the local session, even when the API call fails (AC11);
     * the session state then swaps the root back to Log in (D59).
     */
    fun logOut() {
        if (mutableState.value.isLoggingOut) return
        mutableState.update { it.copy(isLoggingOut = true) }
        viewModelScope.launch { authRepository.logOut() }
    }
}
