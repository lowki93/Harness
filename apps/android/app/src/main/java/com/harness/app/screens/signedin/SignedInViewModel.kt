package com.harness.app.screens.signedin

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.core.model.User
import com.harness.app.core.repository.AuthRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** [email] comes from the signed-in state that shows the screen, so it is there on the first frame (D60). */
internal data class SignedInUiState(val email: String, val isLoggingOut: Boolean = false)

internal class SignedInViewModel(
    user: User,
    private val authRepository: AuthRepository,
) : ViewModel() {

    private val mutableState = MutableStateFlow(SignedInUiState(email = user.email))
    val state: StateFlow<SignedInUiState> = mutableState.asStateFlow()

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
