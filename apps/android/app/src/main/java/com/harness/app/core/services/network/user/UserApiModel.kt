package com.harness.app.core.services.network.user

import com.harness.app.core.model.Device
import com.harness.app.core.model.User
import java.time.Instant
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

/** One entry of `SessionsResponse.sessions` of `GET /v1/users/me/sessions`. */
@Serializable
internal data class SessionApiModel(
    val id: String,
    val label: String?,
    val signedInAt: String,
    val lastActiveAt: String,
    val current: Boolean,
)

/** Throws `DateTimeParseException` on a date that is not ISO 8601; the network service maps it to an unexpected error. */
internal fun SessionApiModel.toModel(): Device = Device(
    id = id,
    label = label,
    signedInAt = Instant.parse(signedInAt),
    lastActiveAt = Instant.parse(lastActiveAt),
    isCurrent = current,
)

/** `GET /v1/users/me/sessions`, current device first. */
@Serializable
internal data class SessionsApiModel(val sessions: List<SessionApiModel>)
