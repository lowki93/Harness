package com.harness.app.core.services.network.auth

import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.services.network.Endpoint
import com.harness.app.core.services.network.HttpMethod
import kotlinx.serialization.json.Json

/** The `/v1/auth` routes. Sign up, log in, verify, resend and the password reset are public; the client adds the Bearer token to log out (D48). */
internal sealed class AuthEndpoint : Endpoint {

    /** Plain classes, not data classes, so printing an endpoint never shows the password. */
    class SignUp(val email: Email, val password: Password) : AuthEndpoint()

    /** The typed password is sent as is: log in applies no client rule (D51). */
    class LogIn(val email: Email, val password: String) : AuthEndpoint()

    /** Plain classes, so printing never shows the token or the code. */
    class Verify(val verificationToken: String, val code: VerificationCode) : AuthEndpoint()

    class ResendVerification(val verificationToken: String) : AuthEndpoint()

    /** Public; the answer is the same for an unknown email (D6). */
    class RequestPasswordReset(val email: Email) : AuthEndpoint()

    /** Plain class, so printing never shows the token, the code or the new password. */
    class ConfirmPasswordReset(val resetToken: String, val code: VerificationCode, val newPassword: Password) : AuthEndpoint()

    data object LogOut : AuthEndpoint()

    override val path: String
        get() = when (this) {
            is SignUp -> "/v1/auth/sign-up"
            is LogIn -> "/v1/auth/log-in"
            LogOut -> "/v1/auth/log-out"
            is Verify -> "/v1/auth/verify"
            is ResendVerification -> "/v1/auth/verification/resend"
            is RequestPasswordReset -> "/v1/auth/password-reset"
            is ConfirmPasswordReset -> "/v1/auth/password-reset/confirm"
        }

    override val method: HttpMethod
        get() = when (this) {
            is SignUp, is LogIn, is Verify, is ResendVerification, is RequestPasswordReset, is ConfirmPasswordReset, LogOut ->
                HttpMethod.POST
        }

    override val requiresAuthentication: Boolean
        get() = when (this) {
            is SignUp, is LogIn, is Verify, is ResendVerification, is RequestPasswordReset, is ConfirmPasswordReset -> false
            LogOut -> true
        }

    override val body: ByteArray?
        get() = when (this) {
            is SignUp -> CredentialsApiModel(email.value, password.value).encoded()
            is LogIn -> CredentialsApiModel(email.value, password).encoded()
            is Verify -> Json.encodeToString(VerifyApiModel(verificationToken, code.value)).toByteArray()
            is ResendVerification -> Json.encodeToString(ResendVerificationApiModel(verificationToken)).toByteArray()
            is RequestPasswordReset -> Json.encodeToString(PasswordResetRequestApiModel(email.value)).toByteArray()
            is ConfirmPasswordReset ->
                Json.encodeToString(PasswordResetConfirmApiModel(resetToken, code.value, newPassword.value)).toByteArray()
            LogOut -> null
        }
}

private fun CredentialsApiModel.encoded(): ByteArray = Json.encodeToString(this).toByteArray()
