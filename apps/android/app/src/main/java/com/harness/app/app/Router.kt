package com.harness.app.app

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelStoreOwner
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Navigation inside one flow, the equivalent of the SwiftRouting router on iOS. View models receive it, never a screen. */
internal interface Navigator<R : Any> {
    /** The screen on top of the stack: the root view model reads it to know whether a code screen is shown (D31). */
    val current: R?

    fun push(route: R)

    /** Goes back one screen; does nothing on the root. */
    fun pop()

    /** Goes back to the root screen; does nothing on the root. */
    fun popToRoot()
}

/**
 * The state-driven back stack of one flow (D22: no navigation-compose). Each entry owns a [ViewModelStore],
 * so a screen's view model survives rotation and while covered, and is cleared when its entry is popped.
 */
internal class Router<R : Any>(root: R) : ViewModel(), Navigator<R> {

    /** One back-stack entry; [id] tells apart two visits of the same route. */
    data class Entry<R : Any>(val id: Int, val route: R)

    private var nextId = 0
    private val stores = mutableMapOf<Int, ViewModelStore>()
    private val mutableEntries = MutableStateFlow(listOf(Entry(nextId++, root)))
    val entries: StateFlow<List<Entry<R>>> = mutableEntries.asStateFlow()

    override val current: R get() = mutableEntries.value.last().route

    override fun push(route: R) {
        mutableEntries.value += Entry(nextId++, route)
    }

    override fun pop() {
        val current = mutableEntries.value
        if (current.size <= 1) return
        mutableEntries.value = current.dropLast(1)
        stores.remove(current.last().id)?.clear()
    }

    override fun popToRoot() {
        val current = mutableEntries.value
        if (current.size <= 1) return
        mutableEntries.value = current.take(1)
        current.drop(1).forEach { stores.remove(it.id)?.clear() }
    }

    /** The view-model owner of [entry]'s screen. */
    fun owner(entry: Entry<R>): ViewModelStoreOwner = object : ViewModelStoreOwner {
        override val viewModelStore: ViewModelStore = stores.getOrPut(entry.id) { ViewModelStore() }
    }

    override fun onCleared() {
        stores.values.forEach { it.clear() }
        stores.clear()
    }
}
