package com.harness.app.app

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.SessionState
import com.harness.app.core.repository.UserRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.launch

/** Follows the session state that picks the flow (D59), with no request for the first value (works offline, AC13). */
internal class RootViewModel(private val repository: UserRepository) : ViewModel() {

    private val mutableState = MutableStateFlow<SessionState?>(null)

    /** `null` until the session state is loaded. */
    val state: StateFlow<SessionState?> = mutableState.asStateFlow()

    init {
        viewModelScope.launch {
            var isFirst = true
            repository.sessionStates().filterNotNull().collect { state ->
                mutableState.value = state
                // Only a session restored at launch is checked (D16, D60): a log in or sign up was just answered by the
                // API, and a later activity in the same process restored nothing.
                if (isFirst && repository.claimLaunchCheck() && state is SessionState.SignedIn) refreshRestoredSession()
                isFirst = false
            }
        }
    }

    /**
     * An expired or rejected session is cleared by the repository, which publishes signed out;
     * a transport error keeps the user signed in. The result needs no handling here.
     */
    private fun refreshRestoredSession() {
        viewModelScope.launch {
            try {
                repository.refreshCurrentUser()
            } catch (error: AuthError) {
                // Already reflected in the session state.
            }
        }
    }
}
