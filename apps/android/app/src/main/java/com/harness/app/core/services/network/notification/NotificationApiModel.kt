package com.harness.app.core.services.network.notification

import com.harness.app.core.model.ChannelSwitches
import com.harness.app.core.model.NotificationFeed
import com.harness.app.core.model.NotificationItem
import com.harness.app.core.model.NotificationSettings
import com.harness.app.core.model.NotificationType
import java.time.Instant
import kotlinx.serialization.Serializable

/** One entry of `NotificationList.items`. [type] stays a string so a type this app does not know yet is skipped, not fatal. */
@Serializable
internal data class NotificationApiModel(
    val id: String,
    val type: String,
    val deviceLabel: String? = null,
    val actorDeviceLabel: String? = null,
    val createdAt: String,
    val read: Boolean,
)

internal fun String.toNotificationType(): NotificationType? = when (this) {
    "new_sign_in" -> NotificationType.NewSignIn
    "device_logged_out" -> NotificationType.DeviceLoggedOut
    else -> null
}

/** Throws `DateTimeParseException` on a date that is not ISO 8601, or `IllegalArgumentException` on an unknown type. */
internal fun NotificationApiModel.toModel(): NotificationItem = NotificationItem(
    id = id,
    type = requireNotNull(type.toNotificationType()) { "Unknown notification type" },
    deviceLabel = deviceLabel,
    actorDeviceLabel = actorDeviceLabel,
    createdAt = Instant.parse(createdAt),
    isRead = read,
)

/** `NotificationList` of `GET /v1/users/me/notifications`. */
@Serializable
internal data class NotificationListApiModel(val items: List<NotificationApiModel>, val unreadCount: Int)

/** Items of a type this version does not know are left out; the unread count still counts them. */
internal fun NotificationListApiModel.toModel(): NotificationFeed =
    NotificationFeed(items.filter { it.type.toNotificationType() != null }.map { it.toModel() }, unreadCount)

@Serializable
internal data class ChannelSwitchesApiModel(val email: Boolean, val push: Boolean)

/** `NotificationSettings`: the body of `PUT /v1/users/me/notification-settings` and the answer of both calls. */
@Serializable
internal data class NotificationSettingsApiModel(val newSignIn: ChannelSwitchesApiModel, val deviceLoggedOut: ChannelSwitchesApiModel) {
    fun toModel(): NotificationSettings = NotificationSettings(newSignIn.toModel(), deviceLoggedOut.toModel())

    companion object {
        fun from(settings: NotificationSettings): NotificationSettingsApiModel = NotificationSettingsApiModel(
            ChannelSwitchesApiModel(settings.newSignIn.email, settings.newSignIn.push),
            ChannelSwitchesApiModel(settings.deviceLoggedOut.email, settings.deviceLoggedOut.push),
        )
    }
}

private fun ChannelSwitchesApiModel.toModel(): ChannelSwitches = ChannelSwitches(email, push)

/** The body of `PUT /push-registration`. */
@Serializable
internal data class PushRegistrationApiModel(val token: String)
