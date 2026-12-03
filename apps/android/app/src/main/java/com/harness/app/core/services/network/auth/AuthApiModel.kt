package com.harness.app.core.services.network.auth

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
