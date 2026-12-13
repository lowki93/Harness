package com.harness.app.core.services.network.notification

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.NotificationFeed
import com.harness.app.core.model.NotificationSettings
import com.harness.app.core.services.network.ApiClient
import com.harness.app.core.services.network.ApiError
import com.harness.app.core.services.network.toAuthError
import java.time.format.DateTimeParseException
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json

/** Throws [AuthError] only; a rejected token means the session is over (D56). */
internal interface NotificationNetworkService {
    suspend fun notifications(): NotificationFeed

    suspend fun markAllRead()

    suspend fun settings(): NotificationSettings

    /** Saves the whole matrix and returns the saved one. */
    suspend fun updateSettings(settings: NotificationSettings): NotificationSettings

    /** Registers [token] for the current session; the API moves it from another session if it was there. */
    suspend fun registerPush(token: String)

    /** Removes the current session's registration. */
    suspend fun unregisterPush()
}

internal class DefaultNotificationNetworkService(
    private val apiClient: ApiClient,
    private val json: Json,
) : NotificationNetworkService {

    override suspend fun notifications(): NotificationFeed = decode {
        json.decodeFromString<NotificationListApiModel>(send(NotificationEndpoint.Notifications).decodeToString()).toModel()
    }

    override suspend fun markAllRead() {
        send(NotificationEndpoint.MarkAllRead)
    }

    override suspend fun settings(): NotificationSettings = decode {
        json.decodeFromString<NotificationSettingsApiModel>(send(NotificationEndpoint.Settings).decodeToString()).toModel()
    }

    override suspend fun updateSettings(settings: NotificationSettings): NotificationSettings = decode {
        json.decodeFromString<NotificationSettingsApiModel>(send(NotificationEndpoint.UpdateSettings(settings)).decodeToString()).toModel()
    }

    override suspend fun registerPush(token: String) {
        send(NotificationEndpoint.RegisterPush(token))
    }

    override suspend fun unregisterPush() {
        send(NotificationEndpoint.UnregisterPush)
    }

    private suspend fun send(endpoint: NotificationEndpoint): ByteArray = try {
        apiClient.send(endpoint)
    } catch (error: ApiError) {
        throw error.toSessionError()
    }

    /** A body that does not decode is an unexpected failure; [AuthError] from the request passes through. */
    private suspend fun <T> decode(block: suspend () -> T): T = try {
        block()
    } catch (error: SerializationException) {
        throw AuthError.Unexpected
    } catch (error: IllegalArgumentException) {
        throw AuthError.Unexpected
    } catch (error: DateTimeParseException) {
        throw AuthError.Unexpected
    }
}

/** Like the shared mapping, except any other 401 means the stored session is no longer valid. */
private fun ApiError.toSessionError(): AuthError = when (this) {
    is ApiError.HttpStatus if code == 401 && errorCode == "session_expired" -> AuthError.SessionExpired
    is ApiError.HttpStatus if code == 401 -> AuthError.SignedOut
    else -> toAuthError()
}
