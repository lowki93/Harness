package com.harness.app.core.services.network.passkey

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.TwoFactorStatus
import com.harness.app.core.services.network.ApiClient
import com.harness.app.core.services.network.ApiError
import com.harness.app.core.services.network.toSessionError
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json

/** Throws [AuthError] only; a rejected token means the session is over (D56). */
internal interface PasskeyNetworkService {
    /** `200`: how many passkeys the User has, so the app shows whether two-factor is on. */
    suspend fun twoFactorStatus(): TwoFactorStatus
}

internal class DefaultPasskeyNetworkService(
    private val apiClient: ApiClient,
    private val json: Json,
) : PasskeyNetworkService {

    override suspend fun twoFactorStatus(): TwoFactorStatus = try {
        json.decodeFromString<PasskeysApiModel>(send(PasskeyEndpoint.Passkeys).decodeToString()).toModel()
    } catch (error: SerializationException) {
        throw AuthError.Unexpected
    } catch (error: IllegalArgumentException) {
        throw AuthError.Unexpected
    }

    private suspend fun send(endpoint: PasskeyEndpoint): ByteArray = try {
        apiClient.send(endpoint)
    } catch (error: ApiError) {
        throw error.toSessionError()
    }
}
