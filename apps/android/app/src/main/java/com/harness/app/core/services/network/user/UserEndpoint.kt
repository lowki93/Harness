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

    /** Plain classes, not data classes, so printing an endpoint never shows a password or the code (D28). */
    class ChangePassword(val currentPassword: String, val newPassword: Password) : UserEndpoint()

    class RequestEmailChange(val newEmail: Email, val currentPassword: String) : UserEndpoint()

    class ConfirmEmailChange(val code: VerificationCode) : UserEndpoint()

    data object ResendEmailChange : UserEndpoint()

    class DeleteUser(val currentPassword: String) : UserEndpoint()

    data object Sessions : UserEndpoint()

    class LogOutSession(val id: String) : UserEndpoint()

    data object LogOutOtherSessions : UserEndpoint()

    override val path: String
        get() = when (this) {
            Me -> "/v1/users/me"
            is UpdateProfile -> "/v1/users/me/profile"
            is ChangePassword -> "/v1/users/me/password"
            is RequestEmailChange -> "/v1/users/me/email"
            is ConfirmEmailChange -> "/v1/users/me/email/verify"
            ResendEmailChange -> "/v1/users/me/email/resend"
            is DeleteUser -> "/v1/users/me/delete"
            Sessions -> "/v1/users/me/sessions"
            is LogOutSession -> "/v1/users/me/sessions/$id/log-out"
            LogOutOtherSessions -> "/v1/users/me/sessions/log-out-others"
        }

    override val method: HttpMethod
        get() = when (this) {
            Me, Sessions -> HttpMethod.GET
            is UpdateProfile -> HttpMethod.PUT
            is ChangePassword, is RequestEmailChange, is ConfirmEmailChange, ResendEmailChange, is DeleteUser,
            is LogOutSession, LogOutOtherSessions -> HttpMethod.POST
        }

    override val body: ByteArray?
        get() = when (this) {
            Me, ResendEmailChange, Sessions, is LogOutSession, LogOutOtherSessions -> null
            is UpdateProfile -> Json.encodeToString(UpdateProfileApiModel(username?.value, fullName?.value)).toByteArray()
            is ChangePassword -> Json.encodeToString(ChangePasswordApiModel(currentPassword, newPassword.value)).toByteArray()
            is RequestEmailChange -> Json.encodeToString(ChangeEmailApiModel(newEmail.value, currentPassword)).toByteArray()
            is ConfirmEmailChange -> Json.encodeToString(ConfirmEmailChangeApiModel(code.value)).toByteArray()
            is DeleteUser -> Json.encodeToString(DeleteUserApiModel(currentPassword)).toByteArray()
        }
}
