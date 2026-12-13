package com.harness.app.core.services.network.notification

import com.harness.app.core.model.NotificationSettings
import com.harness.app.core.services.network.Endpoint
import com.harness.app.core.services.network.HttpMethod
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

/** The notification routes under `/v1/users/me`. The client adds the Bearer token (D48). */
internal sealed class NotificationEndpoint : Endpoint {
    /** The 50 most recent, newest first, with the unread count; no side effect. */
    data object Notifications : NotificationEndpoint()

    /** Marks every unread notification of the User read. */
    data object MarkAllRead : NotificationEndpoint()

    data object Settings : NotificationEndpoint()

    /** Saves the whole matrix at once. */
    data class UpdateSettings(val settings: NotificationSettings) : NotificationEndpoint()

    override val path: String
        get() = when (this) {
            Notifications -> "/v1/users/me/notifications"
            MarkAllRead -> "/v1/users/me/notifications/read"
            Settings, is UpdateSettings -> "/v1/users/me/notification-settings"
        }

    override val method: HttpMethod
        get() = when (this) {
            Notifications, Settings -> HttpMethod.GET
            MarkAllRead -> HttpMethod.POST
            is UpdateSettings -> HttpMethod.PUT
        }

    override val body: ByteArray?
        get() = when (this) {
            Notifications, MarkAllRead, Settings -> null
            is UpdateSettings -> Json.encodeToString(NotificationSettingsApiModel.from(settings)).toByteArray()
        }
}
