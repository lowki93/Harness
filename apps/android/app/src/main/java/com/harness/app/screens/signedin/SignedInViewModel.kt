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
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * [profile] starts from the signed-in state that shows the screen (the email alone), so the card is there on the
 * first frame (D60), and is replaced by the saved profile each time the screen shows (AC27).
 * [status] is the last change that succeeded, announced under the card (D27).
 */
internal data class SignedInUiState(
    val profile: Profile,
    val isLoggingOut: Boolean = false,
    val status: ChangeStatus? = null,
) {
    val email: String get() = profile.email
}

internal class SignedInViewModel(
    user: User,
    private val authRepository: AuthRepository,
    private val userRepository: UserRepository,
    private val navigator: Navigator<AppRoute>,
) : ViewModel() {

    private val mutableState = MutableStateFlow(SignedInUiState(profile = Profile(email = user.email)))
    val state: StateFlow<SignedInUiState> = mutableState.asStateFlow()

    // A confirmed email change saves a new session state: follow it, since this model outlives the screens above it (D27).
    init {
        viewModelScope.launch {
            userRepository.sessionStates().collect { sessionState ->
                if (sessionState is SessionState.SignedIn) mutableState.update { it.copy(profile = it.profile.copy(email = sessionState.user.email)) }
            }
        }
    }

    fun changePassword() = open(AppRoute.ChangePassword)

    fun devices() = open(AppRoute.Devices)

    fun changeEmail() = open(AppRoute.ChangeEmail)

    fun editProfile() = open(AppRoute.Profile)

    fun deleteUser() = open(AppRoute.DeleteUser)

    /**
     * Called each time the screen shows: reads the one-shot status a change screen left (D27) and reloads the profile,
     * so a change made here or on another client shows (AC27). A failed read keeps the card as it was.
     */
    fun onShown() {
        viewModelScope.launch {
            userRepository.consumeChangeStatus()?.let { status -> mutableState.update { it.copy(status = status) } }
        }
        viewModelScope.launch {
            try {
                val profile = userRepository.profile()
                mutableState.update { it.copy(profile = profile) }
            } catch (error: AuthError) {
                // Nothing to show: an ended session swaps the root, any other failure keeps the last card.
            }
        }
    }

    private fun open(route: AppRoute) {
        mutableState.update { it.copy(status = null) }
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
