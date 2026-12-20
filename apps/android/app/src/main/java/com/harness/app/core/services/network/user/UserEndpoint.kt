package com.harness.app.core.services.network.user

import com.harness.app.core.model.Email
import com.harness.app.core.model.FullName
import com.harness.app.core.model.Password
import com.harness.app.core.model.Username
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.services.network.Endpoint
import com.harness.app.core.services.network.HttpMethod
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

/** The `/v1/users` routes. The client adds the Bearer token (D48). */
internal sealed class UserEndpoint : Endpoint {
    data object Me : UserEndpoint()

    /** Replaces both fields at once; `null` clears one (AC6, AC10). */
    class UpdateProfile(val username: Username?, val fullName: FullName?) : UserEndpoint()

    /** Asks for a presigned URL to PUT the photo to (D18); throttled to 10 an hour (D27). */
    class RequestAvatarUpload(val contentType: String, val contentLength: Int) : UserEndpoint()

    /** Tells the API the photo is uploaded; it answers the profile with the new avatar URL. */
    data class ConfirmAvatar(val key: String) : UserEndpoint()

    data object RemoveAvatar : UserEndpoint()

    /** Plain classes, not data classes, so printing an endpoint never shows a password or the code (D28). */
    class ChangePassword(val currentPassword: String, val newPassword: Password) : UserEndpoint()

    class RequestEmailChange(val newEmail: Email, val currentPassword: String) : UserEndpoint()

    class ConfirmEmailChange(val code: VerificationCode) : UserEndpoint()

    data object ResendEmailChange : UserEndpoint()

    class DeleteUser(val currentPassword: String) : UserEndpoint()

    data object Sessions : UserEndpoint()

    /** The User's passkeys: the app only counts them, the web manages them (D18). */
    data object Passkeys : UserEndpoint()

    /** The live profile stream (SSE): the current profile first, then one per change (D23). */
    data object Events : UserEndpoint()

    class LogOutSession(val id: String) : UserEndpoint()

    data object LogOutOtherSessions : UserEndpoint()

    override val path: String
        get() = when (this) {
            Me -> "/v1/users/me"
            is UpdateProfile -> "/v1/users/me/profile"
            is RequestAvatarUpload -> "/v1/users/me/avatar/upload"
            is ConfirmAvatar, RemoveAvatar -> "/v1/users/me/avatar"
            is ChangePassword -> "/v1/users/me/password"
            is RequestEmailChange -> "/v1/users/me/email"
            is ConfirmEmailChange -> "/v1/users/me/email/verify"
            ResendEmailChange -> "/v1/users/me/email/resend"
            is DeleteUser -> "/v1/users/me/delete"
            Sessions -> "/v1/users/me/sessions"
            Passkeys -> "/v1/users/me/passkeys"
            Events -> "/v1/users/me/events"
            is LogOutSession -> "/v1/users/me/sessions/$id/log-out"
            LogOutOtherSessions -> "/v1/users/me/sessions/log-out-others"
        }

    override val method: HttpMethod
        get() = when (this) {
            Me, Sessions, Passkeys, Events -> HttpMethod.GET
            is UpdateProfile, is ConfirmAvatar -> HttpMethod.PUT
            RemoveAvatar -> HttpMethod.DELETE
            is RequestAvatarUpload, is ChangePassword, is RequestEmailChange, is ConfirmEmailChange, ResendEmailChange, is DeleteUser,
            is LogOutSession, LogOutOtherSessions -> HttpMethod.POST
        }

    override val headers: Map<String, String>
        get() = if (this == Events) mapOf("Accept" to "text/event-stream") else emptyMap()

    override val body: ByteArray?
        get() = when (this) {
            Me, ResendEmailChange, Sessions, Passkeys, Events, is LogOutSession, LogOutOtherSessions, RemoveAvatar -> null
            is UpdateProfile -> Json.encodeToString(UpdateProfileApiModel(username?.value, fullName?.value)).toByteArray()
            is RequestAvatarUpload -> Json.encodeToString(AvatarUploadRequestApiModel(contentType, contentLength)).toByteArray()
            is ConfirmAvatar -> Json.encodeToString(ConfirmAvatarApiModel(key)).toByteArray()
            is ChangePassword -> Json.encodeToString(ChangePasswordApiModel(currentPassword, newPassword.value)).toByteArray()
            is RequestEmailChange -> Json.encodeToString(ChangeEmailApiModel(newEmail.value, currentPassword)).toByteArray()
            is ConfirmEmailChange -> Json.encodeToString(ConfirmEmailChangeApiModel(code.value)).toByteArray()
            is DeleteUser -> Json.encodeToString(DeleteUserApiModel(currentPassword)).toByteArray()
        }
}
