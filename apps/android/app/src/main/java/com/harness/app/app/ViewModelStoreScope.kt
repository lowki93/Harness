package com.harness.app.app

import androidx.activity.compose.LocalActivity
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.viewmodel.compose.LocalViewModelStoreOwner
import androidx.lifecycle.viewmodel.compose.viewModel

/**
 * Gives [content] its own view models for as long as it stays on screen: kept across rotation, cleared when
 * [content] leaves (a flow swap on sign-in or sign-out), so a later Log in starts from a fresh view model.
 */
@Composable
internal fun ViewModelStoreScope(key: String, content: @Composable () -> Unit) {
    val stores: ScopedViewModelStores = viewModel()
    val activity = LocalActivity.current
    val owner = remember(key) {
        object : ViewModelStoreOwner {
            override val viewModelStore: ViewModelStore = stores.store(key)
        }
    }
    DisposableEffect(key) {
        onDispose {
            // A rotation recomposes the same flow: keep its view models.
            if (activity?.isChangingConfigurations != true) stores.clear(key)
        }
    }
    CompositionLocalProvider(LocalViewModelStoreOwner provides owner, content = content)
}

/** Holds the scoped stores in the activity's own store, so they outlive a configuration change. */
internal class ScopedViewModelStores : ViewModel() {
    private val stores = mutableMapOf<String, ViewModelStore>()

    /**
     * The root shows one flow at a time, so asking for [key] clears every other store: a flow disposed during a
     * configuration change (kept for a rotation) but never shown again cannot come back with its old view models.
     */
    fun store(key: String): ViewModelStore {
        stores.keys.filter { it != key }.forEach(::clear)
        return stores.getOrPut(key) { ViewModelStore() }
    }

    fun clear(key: String) {
        stores.remove(key)?.clear()
    }

    override fun onCleared() {
        stores.values.forEach { it.clear() }
        stores.clear()
    }
}
