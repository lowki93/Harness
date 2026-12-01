package com.harness.app.app

import androidx.activity.compose.BackHandler
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.lifecycle.viewmodel.compose.LocalViewModelStoreOwner

/** Shows the top screen of [router] inside its entry's view-model scope; system back pops (AC2). */
@Composable
internal fun <R : Any> RoutingHost(router: RouterViewModel<R>, content: @Composable (R) -> Unit) {
    val entries by router.entries.collectAsState()
    val top = entries.last()
    BackHandler(enabled = entries.size > 1) { router.pop() }
    key(top.id) {
        CompositionLocalProvider(LocalViewModelStoreOwner provides router.owner(top)) {
            content(top.route)
        }
    }
}
