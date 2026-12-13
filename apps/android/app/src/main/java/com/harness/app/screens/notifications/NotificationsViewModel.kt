package com.harness.app.screens.notifications

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.NotificationItem
import com.harness.app.core.repository.NotificationRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * [items] are as the API last listed them, newest first: the new ones stay marked while the screen is shown even though
 * they are marked read on the server right after (D17). [error] feeds the banner and leaves the list as it was.
 */
internal data class NotificationsUiState(
    val items: List<NotificationItem> = emptyList(),
    val isLoading: Boolean = true,
    val error: AuthError? = null,
) {
    /** Nothing to list: loaded, no failure, no item. */
    val isEmpty: Boolean get() = !isLoading && error == null && items.isEmpty()
}

internal class NotificationsViewModel(private val repository: NotificationRepository) : ViewModel() {

    private val mutableState = MutableStateFlow(NotificationsUiState())
    val state: StateFlow<NotificationsUiState> = mutableState.asStateFlow()
    private var isReading = false

    /**
     * Called each time the tab shows and each time the app returns to the foreground while it shows (D36): reads the list,
     * then marks everything read when something was unread (D17). A failed mark is silent: the next visit marks again.
     */
    fun onShown() {
        if (isReading) return
        isReading = true
        viewModelScope.launch {
            try {
                val feed = repository.notifications()
                mutableState.update { it.copy(items = feed.items, isLoading = false, error = null) }
                if (feed.unreadCount > 0) markAllRead()
            } catch (error: AuthError) {
                // An ended session swaps the root, so it needs no banner.
                val shown = error.takeUnless { it == AuthError.SessionExpired || it == AuthError.SignedOut }
                mutableState.update { it.copy(isLoading = false, error = shown) }
            } finally {
                isReading = false
            }
        }
    }

    private suspend fun markAllRead() {
        try {
            repository.markAllRead()
        } catch (error: AuthError) {
            // Silent: the list is already shown, and the badge keeps its count until a mark succeeds.
        }
    }
}
