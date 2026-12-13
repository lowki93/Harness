package com.harness.app.app.main

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.viewmodel.compose.viewModel
import com.harness.app.R
import com.harness.app.app.LocalAppDependencies
import com.harness.app.app.Router
import com.harness.app.app.RoutingHost
import com.harness.app.core.model.User
import com.harness.app.design.components.content.TabAvatar
import com.harness.app.design.formatter.NotificationFormatter
import com.harness.app.design.formatter.stringResource
import com.harness.app.design.theme.HarnessTheme
import com.harness.app.screens.changeemail.ChangeEmailScreen
import com.harness.app.screens.changepassword.ChangePasswordScreen
import com.harness.app.screens.confirmemail.ConfirmEmailScreen
import com.harness.app.screens.deleteuser.DeleteUserScreen
import com.harness.app.screens.devices.DevicesScreen
import com.harness.app.screens.notifications.NotificationsScreen
import com.harness.app.screens.notificationsettings.NotificationSettingsScreen
import com.harness.app.screens.profile.ProfileScreen
import com.harness.app.screens.security.SecurityScreen
import com.harness.app.screens.signedin.SignedInScreen

/**
 * The signed-in flow while a session exists (D59): a Material 3 navigation bar with the Notifications and Settings tabs (D26),
 * each with its own back stack that survives tab switches (D39). It opens on Settings (D17).
 * [user] comes from the signed-in state, so Signed in shows it on the first frame without reading storage (D60).
 */
@Composable
internal fun AppFlow(user: User) {
    val dependencies = LocalAppDependencies.current
    val tabs = viewModel { dependencies.makeAppTabsViewModel(user) }
    val notificationsRouter = viewModel(key = "notifications") { Router(NotificationsRoute.List) }
    val settingsRouter = viewModel(key = "settings") { Router(AppRoute.Home) }
    val state by tabs.state.collectAsState()
    // Back from the background: the badge refreshes when Notifications is not the tab that does it (D36).
    LifecycleResumeEffect(Unit) {
        tabs.onForeground()
        onPauseOrDispose { }
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = WindowInsets(0),
        bottomBar = { TabBar(state, onSelect = tabs::select) },
    ) { padding ->
        // The bar already clears the system bars: the screens must not pad for them a second time.
        Box(Modifier.padding(padding).consumeWindowInsets(padding)) {
            when (state.selected) {
                AppTab.Notifications -> RoutingHost(notificationsRouter) { route ->
                    when (route) {
                        NotificationsRoute.List -> NotificationsScreen(viewModel { dependencies.makeNotificationsViewModel() })
                    }
                }
                AppTab.Settings -> RoutingHost(settingsRouter) { route ->
                    when (route) {
                        AppRoute.Home -> SignedInScreen(viewModel { dependencies.makeSignedInViewModel(user, settingsRouter, tabs) })
                        AppRoute.ChangePassword -> ChangePasswordScreen(viewModel { dependencies.makeChangePasswordViewModel(settingsRouter) })
                        AppRoute.ChangeEmail -> ChangeEmailScreen(viewModel { dependencies.makeChangeEmailViewModel(settingsRouter) })
                        AppRoute.ConfirmEmail -> ConfirmEmailScreen(viewModel { dependencies.makeConfirmEmailViewModel(settingsRouter) })
                        AppRoute.DeleteUser -> DeleteUserScreen(viewModel { dependencies.makeDeleteUserViewModel(settingsRouter) })
                        AppRoute.Profile -> ProfileScreen(viewModel { dependencies.makeProfileViewModel(settingsRouter) })
                        AppRoute.Security -> SecurityScreen(viewModel { dependencies.makeSecurityViewModel(settingsRouter) })
                        AppRoute.Devices -> DevicesScreen(viewModel { dependencies.makeDevicesViewModel(settingsRouter) })
                        AppRoute.NotificationSettings ->
                            NotificationSettingsScreen(viewModel { dependencies.makeNotificationSettingsViewModel(settingsRouter) })
                    }
                }
            }
        }
    }
}

/** The navigation bar: Notifications (with the unread badge) then Settings (the profile photo as its icon, D27). Each tab is at least 48 dp. */
@Composable
private fun TabBar(state: AppTabsUiState, onSelect: (AppTab) -> Unit) {
    val palette = HarnessTheme.palette
    val colors = NavigationBarItemDefaults.colors(
        selectedIconColor = MaterialTheme.colorScheme.onSurface,
        selectedTextColor = MaterialTheme.colorScheme.onSurface,
        indicatorColor = palette.tabIndicator,
        unselectedIconColor = palette.textMuted,
        unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant,
    )
    val barName = stringResource(R.string.tab_bar_description)
    NavigationBar(
        containerColor = MaterialTheme.colorScheme.surface,
        modifier = Modifier.semantics { contentDescription = barName },
    ) {
        val notificationsName = stringResource(NotificationFormatter.notificationsTab(state.unreadCount))
        NavigationBarItem(
            selected = state.selected == AppTab.Notifications,
            onClick = { onSelect(AppTab.Notifications) },
            icon = {
                BadgedBox(
                    badge = {
                        NotificationFormatter.badge(state.unreadCount)?.let { count ->
                            Badge(containerColor = palette.badge, contentColor = palette.onBadge) { Text(count) }
                        }
                    },
                ) { Icon(painterResource(R.drawable.ic_notifications), contentDescription = null) }
            },
            label = { Text(stringResource(R.string.tab_notifications)) },
            colors = colors,
            // The label alone would not say how many are unread: the tab is named with the count.
            modifier = Modifier.semantics { contentDescription = notificationsName },
        )
        NavigationBarItem(
            selected = state.selected == AppTab.Settings,
            onClick = { onSelect(AppTab.Settings) },
            icon = { TabAvatar(profile = state.avatar, selected = state.selected == AppTab.Settings) },
            label = { Text(stringResource(R.string.tab_settings)) },
            colors = colors,
        )
    }
}
