package com.harness.app.core.services.network.user

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Email
import com.harness.app.core.model.FullName
import com.harness.app.core.model.Profile
import com.harness.app.core.model.Username
import com.harness.app.core.model.Password
import com.harness.app.core.model.User
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.services.network.ApiClient
import com.harness.app.core.services.network.ApiError
import com.harness.app.core.services.network.toSessionError
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json

/** Where to PUT a photo: a presigned [uploadUrl] valid for minutes, and the [key] to confirm once it is stored (D18). */
internal data class AvatarUploadTicket(val uploadUrl: String, val key: String)

/** Throws [AuthError] only; a rejected token means the session is over (D56). */
internal interface UserNetworkService {
    suspend fun me(): User

    /** The profile behind `GET /v1/users/me`: the Signed-in card and the Profile form read it. */
    suspend fun profile(): Profile

    /** Saves both fields at once, a `null` clearing it, and returns the saved profile. */
    suspend fun updateProfile(username: Username?, fullName: FullName?): Profile

    /** Asks where to upload a photo of [contentLength] bytes; throws [AuthError.TooManyAttempts] past 10 an hour (AC22). */
    suspend fun requestAvatarUpload(contentType: String, contentLength: Int): AvatarUploadTicket

    /** Makes the uploaded [key] the avatar and returns the saved profile. */
    suspend fun confirmAvatar(key: String): Profile

    /** Clears the avatar; already none is a success. */
    suspend fun removeAvatar()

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

    override suspend fun profile(): Profile = decodeProfile(send(UserEndpoint.Me))

    override suspend fun updateProfile(username: Username?, fullName: FullName?): Profile =
        decodeProfile(send(UserEndpoint.UpdateProfile(username, fullName)))

    override suspend fun requestAvatarUpload(contentType: String, contentLength: Int): AvatarUploadTicket = try {
        json.decodeFromString<AvatarUploadApiModel>(send(UserEndpoint.RequestAvatarUpload(contentType, contentLength)).decodeToString()).toModel()
    } catch (error: SerializationException) {
        throw AuthError.Unexpected
    } catch (error: IllegalArgumentException) {
        throw AuthError.Unexpected
    }

    override suspend fun confirmAvatar(key: String): Profile = decodeProfile(send(UserEndpoint.ConfirmAvatar(key)))

    override suspend fun removeAvatar() {
        send(UserEndpoint.RemoveAvatar)
    }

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

    private fun decodeProfile(body: ByteArray): Profile = try {
        json.decodeFromString<UserApiModel>(body.decodeToString()).toProfile()
    } catch (error: SerializationException) {
        throw AuthError.Unexpected
    } catch (error: IllegalArgumentException) {
        throw AuthError.Unexpected
    }

    private fun decodeUser(body: ByteArray): User = try {
        json.decodeFromString<UserApiModel>(body.decodeToString()).toModel()
    } catch (error: SerializationException) {
        throw AuthError.Unexpected
    } catch (error: IllegalArgumentException) {
        throw AuthError.Unexpected
    }
}
