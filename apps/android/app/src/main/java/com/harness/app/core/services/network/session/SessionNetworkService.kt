package com.harness.app.core.services.network.session

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Device
import com.harness.app.core.services.network.ApiClient
import com.harness.app.core.services.network.ApiError
import com.harness.app.core.services.network.toSessionError
import java.time.format.DateTimeParseException
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json

/** Throws [AuthError] only; a rejected token means the session is over (D56). */
internal interface SessionNetworkService {
    /** The signed-in devices, this one first (the API's order). */
    suspend fun devices(): List<Device>

    /** Ends the session [id] on the server; that device lands on Log in at its next request. */
    suspend fun logOutDevice(id: String)

    /** Ends every session of the user except this one. */
    suspend fun logOutOtherDevices()
}

internal class DefaultSessionNetworkService(
    private val apiClient: ApiClient,
    private val json: Json,
) : SessionNetworkService {

    override suspend fun devices(): List<Device> = try {
        json.decodeFromString<SessionsApiModel>(send(SessionEndpoint.Sessions).decodeToString()).sessions.map { it.toModel() }
    } catch (error: SerializationException) {
        throw AuthError.Unexpected
    } catch (error: IllegalArgumentException) {
        throw AuthError.Unexpected
    } catch (error: DateTimeParseException) {
        throw AuthError.Unexpected
    }

    override suspend fun logOutDevice(id: String) {
        send(SessionEndpoint.LogOut(id))
    }

    override suspend fun logOutOtherDevices() {
        send(SessionEndpoint.LogOutOthers)
    }

    private suspend fun send(endpoint: SessionEndpoint): ByteArray = try {
        apiClient.send(endpoint)
    } catch (error: ApiError) {
        throw error.toSessionError()
    }
}
