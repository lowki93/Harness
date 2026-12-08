package com.harness.app.mock.app

import com.harness.app.app.Navigator

/** Records navigation instead of performing it. */
internal class NavigatorMock<R : Any> : Navigator<R> {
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
