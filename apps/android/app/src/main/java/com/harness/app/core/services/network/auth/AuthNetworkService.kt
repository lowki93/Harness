package com.harness.app.core.services.network.auth

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.model.Session
import com.harness.app.core.services.network.ApiClient
import com.harness.app.core.services.network.ApiError
import com.harness.app.core.services.network.toAuthError
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json

/** Calls the auth endpoints and throws [AuthError] only: the repository never sees `ApiError` (D56). */
internal interface AuthNetworkService {
    suspend fun signUp(email: Email, password: Password): Session
    suspend fun logIn(email: Email, password: String): Session
    suspend fun logOut()
}

internal class DefaultAuthNetworkService(
    private val apiClient: ApiClient,
    private val json: Json,
) : AuthNetworkService {

    override suspend fun signUp(email: Email, password: Password): Session =
        session(AuthEndpoint.SignUp(email, password))

    override suspend fun logIn(email: Email, password: String): Session =
        session(AuthEndpoint.LogIn(email, password))

    override suspend fun logOut() {
        try {
            apiClient.send(AuthEndpoint.LogOut)
        } catch (error: ApiError) {
            throw error.toAuthError()
        }
    }

    private suspend fun session(endpoint: AuthEndpoint): Session {
        val body = try {
            apiClient.send(endpoint)
        } catch (error: ApiError) {
            throw error.toAuthError()
        }
        return try {
            json.decodeFromString<SessionApiModel>(body.decodeToString()).toModel()
        } catch (error: SerializationException) {
            throw AuthError.Unexpected
        } catch (error: IllegalArgumentException) {
            throw AuthError.Unexpected
        }
    }
}
