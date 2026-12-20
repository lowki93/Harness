package com.harness.app.core.services.network.event

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Profile
import com.harness.app.core.model.ProfileStreamEvent
import com.harness.app.core.services.network.ApiClient
import com.harness.app.core.services.network.ApiError
import com.harness.app.core.services.network.serverSentEvents
import com.harness.app.core.services.network.toSessionError
import com.harness.app.core.services.network.user.UserApiModel
import com.harness.app.core.services.network.user.toProfile
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.mapNotNull
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json

/** Throws [AuthError] only; a rejected token means the session is over (D56). */
internal interface EventNetworkService {
    /**
     * The live profile: the current one first, then one per change (D23), plus a signal per notifications change, until the server closes the stream or the
     * collector is cancelled. Fails with [AuthError] only, before the first profile on a rejected session.
     */
    fun profileEvents(): Flow<ProfileStreamEvent>
}

internal class DefaultEventNetworkService(
    private val apiClient: ApiClient,
    private val json: Json,
) : EventNetworkService {

    override fun profileEvents(): Flow<ProfileStreamEvent> = apiClient.lines(EventEndpoint.Events)
        .serverSentEvents()
        .mapNotNull {
            when (it.name) {
                PROFILE_EVENT -> ProfileStreamEvent.Profile(decodeProfile(it.data))
                NOTIFICATIONS_EVENT -> ProfileStreamEvent.NotificationsChanged
                else -> null
            }
        }
        .catch { error -> throw if (error is ApiError) error.toSessionError() else error }

    private fun decodeProfile(data: String): Profile = try {
        json.decodeFromString<UserApiModel>(data).toProfile()
    } catch (error: SerializationException) {
        throw AuthError.Unexpected
    } catch (error: IllegalArgumentException) {
        throw AuthError.Unexpected
    }
}

private const val PROFILE_EVENT = "profile"
private const val NOTIFICATIONS_EVENT = "notifications"
