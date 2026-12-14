package com.harness.app.mock.services.push

import com.harness.app.core.services.push.NotificationPermission

/** In-memory permission state: [granted] is what the system says, [hasAsked] what the app remembers; [asks] counts [markAsked] calls. */
internal class NotificationPermissionMock(
    var granted: Boolean = false,
    var hasAsked: Boolean = false,
) : NotificationPermission {
    var asks = 0
        private set

    override fun isGranted(): Boolean = granted

    override suspend fun hasAsked(): Boolean = hasAsked

    override suspend fun markAsked() {
        asks++
        hasAsked = true
    }
}
