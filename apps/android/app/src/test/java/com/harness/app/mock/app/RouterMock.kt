package com.harness.app.mock.app

import com.harness.app.app.Router

/** Records navigation instead of performing it. */
internal class RouterMock<R : Any> : Router<R> {
    private val recordedPushes = mutableListOf<R>()
    val pushes: List<R> get() = recordedPushes
    var popCount = 0
        private set

    override fun push(route: R) {
        recordedPushes += route
    }

    override fun pop() {
        popCount++
    }
}
