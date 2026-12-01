package com.harness.app.core.services.network.user

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.User
import com.harness.app.core.services.network.ApiClient
import com.harness.app.core.services.network.ApiError
import com.harness.app.core.services.network.toAuthError
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json

/** Throws [AuthError] only; a rejected token means the session is over (D56). */
internal interface UserNetworkService {
    suspend fun me(): User
}

internal class DefaultUserNetworkService(
    private val apiClient: ApiClient,
    private val json: Json,
) : UserNetworkService {

    override suspend fun me(): User {
        val body = try {
            apiClient.send(UserEndpoint.Me)
        } catch (error: ApiError) {
            throw error.toSessionError()
        }
        return try {
            json.decodeFromString<UserApiModel>(body.decodeToString()).toModel()
        } catch (error: SerializationException) {
            throw AuthError.Unexpected
        } catch (error: IllegalArgumentException) {
            throw AuthError.Unexpected
        }
    }
}

/** Like the shared mapping, except any other 401 means the stored session is no longer valid. */
private fun ApiError.toSessionError(): AuthError = when (this) {
    is ApiError.HttpStatus if code == 401 && errorCode == "session_expired" -> AuthError.SessionExpired
    is ApiError.HttpStatus if code == 401 -> AuthError.SignedOut
    else -> toAuthError()
}
