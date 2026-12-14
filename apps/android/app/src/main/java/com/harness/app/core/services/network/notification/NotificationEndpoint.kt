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

    /** Registers the FCM token for the current session. A plain class, so printing never shows the token. */
    class RegisterPush(val token: String) : NotificationEndpoint() {
        override fun toString(): String = "RegisterPush(token=<redacted>)"
    }

    /** Removes the current session's registration; idempotent. */
    data object UnregisterPush : NotificationEndpoint()

    override val path: String
        get() = when (this) {
            Notifications -> "/v1/users/me/notifications"
            MarkAllRead -> "/v1/users/me/notifications/read"
            Settings, is UpdateSettings -> "/v1/users/me/notification-settings"
            is RegisterPush, UnregisterPush -> "/v1/users/me/push-registration"
        }

    override val method: HttpMethod
        get() = when (this) {
            Notifications, Settings -> HttpMethod.GET
            MarkAllRead -> HttpMethod.POST
            is UpdateSettings, is RegisterPush -> HttpMethod.PUT
            UnregisterPush -> HttpMethod.DELETE
        }

    override val body: ByteArray?
        get() = when (this) {
            Notifications, MarkAllRead, Settings, UnregisterPush -> null
            is RegisterPush -> Json.encodeToString(PushRegistrationApiModel(token)).toByteArray()
            is UpdateSettings -> Json.encodeToString(NotificationSettingsApiModel.from(settings)).toByteArray()
        }
}
