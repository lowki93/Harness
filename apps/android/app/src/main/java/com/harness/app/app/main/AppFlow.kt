package com.harness.app.app.main

import androidx.compose.runtime.Composable
import androidx.lifecycle.viewmodel.compose.viewModel
import com.harness.app.app.LocalAppDependencies
import com.harness.app.app.Router
import com.harness.app.app.RoutingHost
import com.harness.app.core.model.User
import com.harness.app.screens.changeemail.ChangeEmailScreen
import com.harness.app.screens.changepassword.ChangePasswordScreen
import com.harness.app.screens.confirmemail.ConfirmEmailScreen
import com.harness.app.screens.deleteuser.DeleteUserScreen
import com.harness.app.screens.devices.DevicesScreen
import com.harness.app.screens.profile.ProfileScreen
import com.harness.app.screens.security.SecurityScreen
import com.harness.app.screens.signedin.SignedInScreen

/**
 * The signed-in flow, with its own back stack, shown while a session exists (D59).
 * [user] comes from the signed-in state, so Signed in shows it on the first frame without reading storage (D60).
 */
@Composable
internal fun AppFlow(user: User) {
    val dependencies = LocalAppDependencies.current
    val router = viewModel { Router(AppRoute.Home) }
    RoutingHost(router) { route ->
        when (route) {
            AppRoute.Home -> SignedInScreen(viewModel { dependencies.makeSignedInViewModel(user, router) })
            AppRoute.ChangePassword -> ChangePasswordScreen(viewModel { dependencies.makeChangePasswordViewModel(router) })
            AppRoute.ChangeEmail -> ChangeEmailScreen(viewModel { dependencies.makeChangeEmailViewModel(router) })
            AppRoute.ConfirmEmail -> ConfirmEmailScreen(viewModel { dependencies.makeConfirmEmailViewModel(router) })
            AppRoute.DeleteUser -> DeleteUserScreen(viewModel { dependencies.makeDeleteUserViewModel(router) })
            AppRoute.Profile -> ProfileScreen(viewModel { dependencies.makeProfileViewModel(router) })
            AppRoute.Security -> SecurityScreen(viewModel { dependencies.makeSecurityViewModel(router) })
            AppRoute.Devices -> DevicesScreen(viewModel { dependencies.makeDevicesViewModel(router) })
        }
    }
}
