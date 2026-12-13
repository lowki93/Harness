package com.harness.app.core.services.push

import com.harness.app.core.model.AuthError
import com.harness.app.core.repository.NotificationRepository

/** Shows one push; the system notification itself is [PushNotificationPresenter]'s job. */
internal fun interface PushDisplay {
    fun show(message: PushMessage)
}

/**
 * What happens when a push arrives (AC25, D22, D36): an unknown message is ignored, a logged-out device shows nothing and
 * calls nothing, otherwise the notification shows and the unread count refreshes so the badge is right when the app opens.
 */
internal class PushReceiver(
    private val repository: NotificationRepository,
    private val display: PushDisplay,
) {
    suspend fun receive(data: Map<String, String>) {
        val push = PushMessage.parse(data) ?: return
        if (!repository.hasSession()) return
        display.show(push)
        try {
            repository.refreshUnreadCount()
        } catch (error: AuthError) {
            // The badge refreshes on the next foreground.
        }
    }
}
