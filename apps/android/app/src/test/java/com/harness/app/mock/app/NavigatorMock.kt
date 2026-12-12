package com.harness.app.mock.app

import com.harness.app.app.Navigator

/** Records navigation instead of performing it. */
internal class NavigatorMock<R : Any> : Navigator<R> {
    /** The screen on top of the stack; a test sets it to say a code screen is shown. */
    override var current: R? = null

    private val recordedPushes = mutableListOf<R>()
    val pushes: List<R> get() = recordedPushes
    var popCount = 0
        private set
    var popToRootCount = 0
        private set

    override fun push(route: R) {
        recordedPushes += route
    }

    override fun pop() {
        popCount++
    }

    override fun popToRoot() {
        popToRootCount++
    }
}
