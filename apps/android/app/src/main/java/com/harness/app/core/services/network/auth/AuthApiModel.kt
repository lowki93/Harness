package com.harness.app.core.services.network.auth

import com.harness.app.core.model.PendingPasswordReset
import com.harness.app.core.model.PendingSecondFactor
import com.harness.app.core.model.PendingVerification
import com.harness.app.core.model.Session
import kotlinx.serialization.Serializable

/** `SessionResponse` of sign up and log in. */
@Serializable
internal data class SessionApiModel(val token: String, val email: String) {
    override fun toString(): String = "SessionApiModel(email=$email, token=redacted)"
}

internal fun SessionApiModel.toModel(): Session = Session(token = token, email = email)

/** Request body of sign up and log in. */
@Serializable
internal class CredentialsApiModel(val email: String, val password: String)

/** `VerificationRequiredResponse` of sign up (201) and of log in for an unverified user (202). */
@Serializable
internal data class VerificationRequiredApiModel(val verificationToken: String, val email: String) {
    override fun toString(): String = "VerificationRequiredApiModel(email=$email, verificationToken=redacted)"
}

internal fun VerificationRequiredApiModel.toModel(): PendingVerification =
    PendingVerification(email = email, token = verificationToken)

/** Request body of verify. */
@Serializable
internal class VerifyApiModel(val verificationToken: String, val code: String) {
    override fun toString(): String = "VerifyApiModel(verificationToken=redacted, code=redacted)"
}

/** Request body of resend. */
@Serializable
internal class ResendVerificationApiModel(val verificationToken: String) {
    override fun toString(): String = "ResendVerificationApiModel(verificationToken=redacted)"
}

/** Request body of the password reset request. */
@Serializable
internal class PasswordResetRequestApiModel(val email: String)

/** `PasswordResetResponse` (202): the token binds the code screen to this request; the email is the one that was sent. */
@Serializable
internal data class PasswordResetApiModel(val resetToken: String) {
    override fun toString(): String = "PasswordResetApiModel(resetToken=redacted)"
}

internal fun PasswordResetApiModel.toModel(email: String): PendingPasswordReset = PendingPasswordReset(email = email, token = resetToken)

/** Request body of the password reset confirmation. */
@Serializable
internal class PasswordResetConfirmApiModel(val resetToken: String, val code: String, val newPassword: String) {
    override fun toString(): String = "PasswordResetConfirmApiModel(resetToken=redacted, code=redacted, newPassword=redacted)"
}

/** `SecondFactorRequiredResponse` of log in for a User with passkeys (202). */
@Serializable
internal data class SecondFactorRequiredApiModel(val secondFactorToken: String) {
    override fun toString(): String = "SecondFactorRequiredApiModel(secondFactorToken=redacted)"
}

internal fun SecondFactorRequiredApiModel.toModel(): PendingSecondFactor = PendingSecondFactor(token = secondFactorToken)

/** Request body of the email code send. */
@Serializable
internal class SecondFactorTokenApiModel(val secondFactorToken: String) {
    override fun toString(): String = "SecondFactorTokenApiModel(secondFactorToken=redacted)"
}

/** Request body of the email code verification. */
@Serializable
internal class SecondFactorEmailCodeApiModel(val secondFactorToken: String, val code: String) {
    override fun toString(): String = "SecondFactorEmailCodeApiModel(secondFactorToken=redacted, code=redacted)"
}

/** Request body of the handoff exchange: the code the web page handed back, bound to the token the app holds (D26). */
@Serializable
internal class HandoffApiModel(val secondFactorToken: String, val handoffCode: String) {
    override fun toString(): String = "HandoffApiModel(secondFactorToken=redacted, handoffCode=redacted)"
}
