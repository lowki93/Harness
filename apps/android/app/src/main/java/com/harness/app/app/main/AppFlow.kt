package com.harness.app.app.main

import androidx.compose.runtime.Composable
import androidx.lifecycle.viewmodel.compose.viewModel
import com.harness.app.app.LocalAppDependencies
import com.harness.app.app.RouterViewModel
import com.harness.app.app.RoutingHost
import com.harness.app.core.model.User
import com.harness.app.screens.signedin.SignedInScreen

/**
 * The signed-in flow, with its own back stack, shown while a session exists (D59).
 * [user] comes from the signed-in state, so Signed in shows it on the first frame without reading storage (D60).
 */
@Composable
internal fun AppFlow(user: User) {
    val dependencies = LocalAppDependencies.current
    val router = viewModel { RouterViewModel(AppRoute.Home) }
    RoutingHost(router) { route ->
        when (route) {
            AppRoute.Home -> SignedInScreen(viewModel { dependencies.makeSignedInViewModel(user) })
        }
    }
}
