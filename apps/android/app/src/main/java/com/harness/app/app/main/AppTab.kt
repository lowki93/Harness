package com.harness.app.app.main

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Profile
import com.harness.app.core.model.User
import com.harness.app.core.repository.NotificationRepository
import com.harness.app.core.repository.UserRepository
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** The two tabs, in bar order (D15, D17). Each has its own [com.harness.app.app.Router]. */
internal enum class AppTab { Notifications, Settings }

/** What a screen needs to show another tab, for example a link that only the Settings tab can handle. */
internal interface TabSelector {
    fun select(tab: AppTab)
}

/**
 * [selected] is the tab shown (Settings at launch: opening on Notifications would mark everything read at once, D17).
 * [unreadCount] feeds the badge; [avatar] is the profile the Settings tab icon draws: the photo, else the initials (D27, D28).
 */
internal data class AppTabsUiState(
    val selected: AppTab = AppTab.Settings,
    val unreadCount: Int = 0,
    val avatar: Profile,
)

/** Owns the tab bar of the signed-in flow: the selection, the badge and the avatar icon. */
internal class AppTabsViewModel(
    user: User,
    userRepository: UserRepository,
    private val notificationRepository: NotificationRepository,
) : ViewModel(), TabSelector {

    private val mutableState = MutableStateFlow(AppTabsUiState(avatar = Profile(email = user.email)))
    val state: StateFlow<AppTabsUiState> = mutableState.asStateFlow()

    /** Only the latest badge read may write the count: an earlier one still in flight is cancelled (AC1, AC2). */
    private var refreshJob: Job? = null

    init {
        notificationRepository.reset()
        // The same profile store as the Settings screen: a photo changed here or on another device shows at once (D28, AC13).
        viewModelScope.launch {
            userRepository.profileStates().collect { profile ->
                mutableState.update { it.copy(avatar = profile ?: Profile(email = user.email)) }
            }
        }
        viewModelScope.launch { notificationRepository.unreadCount.collect { count -> mutableState.update { it.copy(unreadCount = count) } } }
        // The live stream reports a change (D18): the Notifications screen re-reads itself, so only the other tab asks.
        viewModelScope.launch { notificationRepository.changes.collect { if (mutableState.value.selected != AppTab.Notifications) refreshUnread() } }
        refreshUnread()
        registerPush()
    }

    override fun select(tab: AppTab) = mutableState.update { it.copy(selected = tab) }

    /**
     * The app came back to the foreground (D36). The Notifications screen refreshes itself, so only the other tab
     * asks for the count; a failure keeps the badge as it was.
     */
    fun onForeground() {
        if (mutableState.value.selected != AppTab.Notifications) refreshUnread()
    }

    /** This session's FCM token goes to the API each time a signed-in flow starts: after a sign-in and after a restored launch (AC23). */
    private fun registerPush() {
        viewModelScope.launch {
            try {
                notificationRepository.registerPush()
            } catch (error: AuthError) {
                // Push stays as it was; the next launch or a token refresh tries again.
            }
        }
    }

    private fun refreshUnread() {
        refreshJob?.cancel()
        refreshJob = viewModelScope.launch {
            try {
                notificationRepository.notifications()
            } catch (error: AuthError) {
                // An ended session swaps the root; any other failure keeps the badge.
            }
        }
    }
}
