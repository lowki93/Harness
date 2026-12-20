package com.harness.app.core.services.network.user

import com.harness.app.core.model.Device
import com.harness.app.core.model.TwoFactorStatus
import com.harness.app.core.model.Profile
import com.harness.app.core.model.User
import java.time.Instant
import kotlinx.serialization.Serializable

/** `CurrentUserResponse` of `GET /v1/users/me` and `PUT /v1/users/me/profile`. */
@Serializable
internal data class UserApiModel(
    val email: String,
    val username: String? = null,
    val fullName: String? = null,
    val avatarUrl: String? = null,
)

internal fun UserApiModel.toModel(): User = User(email = email)

internal fun UserApiModel.toProfile(): Profile = Profile(email = email, username = username, fullName = fullName, avatarUrl = avatarUrl)

/** Request body of `PUT /v1/users/me/profile`: no defaults, so a cleared field is sent as an explicit `null`. */
@Serializable
internal data class UpdateProfileApiModel(val username: String?, val fullName: String?)

/** Request body of `POST /v1/users/me/avatar/upload`. */
@Serializable
internal data class AvatarUploadRequestApiModel(val contentType: String, val contentLength: Int)

/** `AvatarUploadResponse`; [expiresAt] is not needed: the client uploads at once. */
@Serializable
internal data class AvatarUploadApiModel(val uploadUrl: String, val key: String, val expiresAt: String? = null)

internal fun AvatarUploadApiModel.toModel(): AvatarUploadTicket = AvatarUploadTicket(uploadUrl = uploadUrl, key = key)

/** Request body of `PUT /v1/users/me/avatar`. */
@Serializable
internal data class ConfirmAvatarApiModel(val key: String)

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

/** One `PasskeyItem` of `GET /v1/users/me/passkeys`; only its presence matters here, the web lists and manages them (D18). */
@Serializable
internal data class PasskeyApiModel(val id: String)

/** `PasskeyListResponse`: the app only counts the passkeys. */
@Serializable
internal data class PasskeysApiModel(val passkeys: List<PasskeyApiModel>)

internal fun PasskeysApiModel.toModel(): TwoFactorStatus = TwoFactorStatus(passkeyCount = passkeys.size)
