package com.harness.app.core.model

import java.time.Instant

/** What a notification tells the User about (D1); also the rows of the settings matrix. */
internal enum class NotificationType { NewSignIn, DeviceLoggedOut }

/**
 * One notification. [deviceLabel] is the new session (sign-in) or the Device logged out; [actorDeviceLabel] is the Device
 * that logged it out, `null` for a sign-in. A `null` label is shown as "Unknown device".
 */
internal data class NotificationItem(
    val id: String,
    val type: NotificationType,
    val deviceLabel: String?,
    val actorDeviceLabel: String?,
    val createdAt: Instant,
    val isRead: Boolean,
)

/** The 50 most recent notifications, newest first; [unreadCount] counts every unread one, not only those listed. */
internal data class NotificationFeed(val items: List<NotificationItem>, val unreadCount: Int)
