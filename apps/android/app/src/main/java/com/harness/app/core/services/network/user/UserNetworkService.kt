package com.harness.app.core.services.network.user

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.model.User
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.services.network.ApiClient
import com.harness.app.core.services.network.ApiError
import com.harness.app.core.services.network.toAuthError
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json

/** Throws [AuthError] only; a rejected token means the session is over (D56). */
internal interface UserNetworkService {
    suspend fun me(): User

    /** Other sessions are revoked by the API; this one keeps working (D9). */
    suspend fun changePassword(currentPassword: String, newPassword: Password)

    /** Sends a code to [newEmail]; nothing changes until it is confirmed. */
    suspend fun requestEmailChange(newEmail: Email, currentPassword: String)

    /** The user with the new email. */
    suspend fun confirmEmailChange(code: VerificationCode): User

    suspend fun resendEmailChange()

    /** Erases the user on the server; nothing local changes here. */
    suspend fun deleteUser(currentPassword: String)
}

internal class DefaultUserNetworkService(
    private val apiClient: ApiClient,
    private val json: Json,
) : UserNetworkService {

    override suspend fun me(): User = decodeUser(send(UserEndpoint.Me))

    override suspend fun changePassword(currentPassword: String, newPassword: Password) {
        send(UserEndpoint.ChangePassword(currentPassword, newPassword))
    }

    override suspend fun requestEmailChange(newEmail: Email, currentPassword: String) {
        send(UserEndpoint.RequestEmailChange(newEmail, currentPassword))
    }

    override suspend fun confirmEmailChange(code: VerificationCode): User =
        decodeUser(send(UserEndpoint.ConfirmEmailChange(code)))

    override suspend fun resendEmailChange() {
        send(UserEndpoint.ResendEmailChange)
    }

    override suspend fun deleteUser(currentPassword: String) {
        send(UserEndpoint.DeleteUser(currentPassword))
    }

    private suspend fun send(endpoint: UserEndpoint): ByteArray = try {
        apiClient.send(endpoint)
    } catch (error: ApiError) {
        throw error.toSessionError()
    }

    private fun decodeUser(body: ByteArray): User = try {
        json.decodeFromString<UserApiModel>(body.decodeToString()).toModel()
    } catch (error: SerializationException) {
        throw AuthError.Unexpected
    } catch (error: IllegalArgumentException) {
        throw AuthError.Unexpected
    }
}

/** Like the shared mapping, except any other 401 means the stored session is no longer valid. */
private fun ApiError.toSessionError(): AuthError = when (this) {
    is ApiError.HttpStatus if code == 401 && errorCode == "session_expired" -> AuthError.SessionExpired
    is ApiError.HttpStatus if code == 401 -> AuthError.SignedOut
    else -> toAuthError()
}
