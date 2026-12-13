package com.harness.app.screens.signedin

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.app.Link
import com.harness.app.app.Navigator
import com.harness.app.app.main.AppLink
import com.harness.app.app.main.AppRoute
import com.harness.app.app.main.AppTab
import com.harness.app.app.main.TabSelector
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
import kotlinx.coroutines.flow.map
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
    private val tabs: TabSelector,
) : ViewModel() {

    private val mutableState = MutableStateFlow(SignedInUiState(email = user.email))
    val state: StateFlow<SignedInUiState> = mutableState.asStateFlow()

    // The store is the one source of the card: another device's change shows with no action (D22, AC1-AC3).
    // A confirmed email change saves a new session state: follow it, since this model outlives the screens above it (D27).
    init {
        viewModelScope.launch {
            userRepository.profileStates().collect { profile -> mutableState.update { it.copy(profile = profile) } }
        }
        // Each link, of this flow or the other, is read once: a cold start finds the one the repository kept (D28, D30, D31).
        viewModelScope.launch {
            merge(
                authRepository.links.arrivals.map { Link.Auth(it) },
                userRepository.links.arrivals.map { Link.App(it) },
            ).collect(::onLink)
        }
        viewModelScope.launch {
            userRepository.sessionStates().collect { sessionState ->
                if (sessionState is SessionState.SignedIn) {
                    mutableState.update { it.copy(email = sessionState.user.email, profile = it.profile?.copy(email = sessionState.user.email)) }
                }
            }
        }
    }

    /**
     * The email-change link goes to Confirm email while that change is pending: shown, it takes the code; not shown, it is
     * pushed and reads the kept code (D30). Any other link leaves a shown Confirm email and its pending change alone, since
     * popping it would cancel the change, and shows the notice there; with it not shown, back to the root with the notice
     * (D31, AC4, AC5). A malformed email-change link while Confirm email is shown changes nothing (AC7).
     */
    private fun onLink(link: Link) {
        // A push tap only shows the Notifications tab; the Settings stack stays as it is (D19).
        if ((link as? Link.App)?.link == AppLink.OpenNotifications) {
            tabs.select(AppTab.Notifications)
            return
        }
        // This model outlives the Settings tab being hidden: a link shows the tab its screens live in (D26).
        tabs.select(AppTab.Settings)
        val isShown = navigator.current == AppRoute.ConfirmEmail
        val app = (link as? Link.App)?.link
        when {
            app is AppLink.Malformed && isShown -> Unit
            app is AppLink.ConfirmEmail && userRepository.pendingEmailChange != null -> {
                userRepository.links.keep(app)
                if (!isShown) {
                    navigator.popToRoot()
                    navigator.push(AppRoute.ConfirmEmail)
                }
            }
            isShown -> userRepository.links.showNotice()
            else -> {
                navigator.popToRoot()
                mutableState.update { it.copy(showsLinkNotice = true) }
            }
        }
    }

    fun security() = open(AppRoute.Security)

    fun editProfile() = open(AppRoute.Profile)

    fun notifications() = open(AppRoute.NotificationSettings)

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
