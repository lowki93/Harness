package com.harness.app.core.services.push

import com.harness.app.core.model.NotificationItem
import com.harness.app.core.model.NotificationType
import com.harness.app.core.services.network.notification.toNotificationType
import java.time.Instant

/**
 * The data-only FCM message the API sends (D22): identifiers and labels, never text; the app builds the localized notification.
 * An absent label stays `null` (shown as "Unknown device").
 */
internal data class PushMessage(
    val notificationId: String,
    val type: NotificationType,
    val deviceLabel: String?,
    val actorDeviceLabel: String?,
) {
    /** The notification as the list will show it, so the formatter gives the push the same copy. */
    fun toItem(at: Instant): NotificationItem = NotificationItem(notificationId, type, deviceLabel, actorDeviceLabel, at, isRead = false)

    companion object {
        /** `null` for a message this app version does not know (a new type, a missing field): it is ignored. */
        fun parse(data: Map<String, String>): PushMessage? {
            val id = data["notificationId"]?.takeIf { it.isNotBlank() } ?: return null
            val type = data["type"]?.toNotificationType() ?: return null
            return PushMessage(id, type, data["deviceLabel"], data["actorDeviceLabel"])
        }
    }
}
