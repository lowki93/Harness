package com.harness.app.core.services.network.user

import com.harness.app.core.model.User
import kotlinx.serialization.Serializable

/** `MeResponse` of `GET /v1/users/me`. */
@Serializable
internal data class UserApiModel(val email: String)

internal fun UserApiModel.toModel(): User = User(email = email)

/** Request body of `POST /v1/users/me/password`. */
@Serializable
internal class ChangePasswordApiModel(val currentPassword: String, val newPassword: String) {
    override fun toString(): String = "ChangePasswordApiModel(currentPassword=redacted, newPassword=redacted)"
}

/** Request body of `POST /v1/users/me/email`. */
@Serializable
internal class ChangeEmailApiModel(val newEmail: String, val currentPassword: String) {
    override fun toString(): String = "ChangeEmailApiModel(newEmail=$newEmail, currentPassword=redacted)"
}

/** Request body of `POST /v1/users/me/email/verify`. */
@Serializable
internal class ConfirmEmailChangeApiModel(val code: String) {
    override fun toString(): String = "ConfirmEmailChangeApiModel(code=redacted)"
}

/** Request body of `POST /v1/users/me/delete`. */
@Serializable
internal class DeleteUserApiModel(val currentPassword: String) {
    override fun toString(): String = "DeleteUserApiModel(currentPassword=redacted)"
}
