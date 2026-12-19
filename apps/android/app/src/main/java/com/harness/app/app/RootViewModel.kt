package com.harness.app.app

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.SessionState
import com.harness.app.core.repository.NotificationRepository
import com.harness.app.core.repository.UserRepository
import kotlin.coroutines.cancellation.CancellationException
import kotlin.random.Random
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.launch

/**
 * Follows the session state that picks the flow (D59), with no request for the first value (works offline, AC13).
 * It also owns the one live profile connection, open while signed in and while the activity is started (D25).
 */
internal class RootViewModel(
    private val repository: UserRepository,
    private val notifications: NotificationRepository,
    /** Adds randomness to a reconnect delay so devices do not reconnect together; a test passes a fixed one. */
    private val jitter: (Long) -> Long = ::randomJitter,
) : ViewModel() {

    private var isSignedIn = false
    private var isForeground = false
    private var streamJob: Job? = null

    private val mutableState = MutableStateFlow<SessionState?>(null)

    /** `null` until the session state is loaded. */
    val state: StateFlow<SessionState?> = mutableState.asStateFlow()

    init {
        viewModelScope.launch {
            var isFirst = true
            repository.sessionStates().filterNotNull().collect { state ->
                mutableState.value = state
                isSignedIn = state is SessionState.SignedIn
                updateStream()
                // Only a session restored at launch is checked (D16, D60): a log in or sign up was just answered by the
                // API, and a later activity in the same process restored nothing.
                if (isFirst && repository.claimLaunchCheck() && state is SessionState.SignedIn) refreshRestoredSession()
                isFirst = false
            }
        }
    }

    /** Called by `MainActivity.onStart` (`true`) and `onStop` (`false`): the connection lives only in the foreground (D11). */
    fun setForeground(foreground: Boolean) {
        isForeground = foreground
        updateStream()
    }

    /** One Job while signed in and started; cancelling it closes the stream. */
    private fun updateStream() {
        if (isSignedIn && isForeground) {
            if (streamJob == null) streamJob = viewModelScope.launch { followProfile() }
        } else {
            streamJob?.cancel()
            streamJob = null
        }
    }

    /**
     * Reconnects until cancelled, with a delay doubling from 1 s to 30 s after each failure and restarting at 1 s after
     * a stream the server ended. A rejected session ends the loop: the repository already cleared it (D13, AC12).
     * The profile itself is refreshed by the first event of each connection (D23), so nothing else is fetched here.
     */
    private suspend fun followProfile() {
        var backoff = INITIAL_BACKOFF_MILLIS
        while (true) {
            try {
                repository.followProfileEvents(notifications::notifyChanged)
                backoff = INITIAL_BACKOFF_MILLIS
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                if (error == AuthError.SessionExpired || error == AuthError.SignedOut) return
            }
            delay(minOf(jitter(backoff), MAX_BACKOFF_MILLIS))
            backoff = minOf(backoff * 2, MAX_BACKOFF_MILLIS)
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

private const val INITIAL_BACKOFF_MILLIS = 1_000L
private const val MAX_BACKOFF_MILLIS = 30_000L

/** Up to a quarter more than [delayMillis]. */
private fun randomJitter(delayMillis: Long): Long = delayMillis + Random.nextLong(delayMillis / 4 + 1)
