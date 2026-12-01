package com.harness.app.core.services.network.auth

import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.services.network.Endpoint
import com.harness.app.core.services.network.HttpMethod
import kotlinx.serialization.json.Json

/** The `/v1/auth` routes. Sign up and log in are public; the client adds the Bearer token to log out (D48). */
internal sealed class AuthEndpoint : Endpoint {

    /** Plain classes, not data classes, so printing an endpoint never shows the password. */
    class SignUp(val email: Email, val password: Password) : AuthEndpoint()

    /** The typed password is sent as is: log in applies no client rule (D51). */
    class LogIn(val email: Email, val password: String) : AuthEndpoint()

    data object LogOut : AuthEndpoint()

    override val path: String
        get() = when (this) {
            is SignUp -> "/v1/auth/sign-up"
            is LogIn -> "/v1/auth/log-in"
            LogOut -> "/v1/auth/log-out"
        }

    override val method: HttpMethod
        get() = when (this) {
            is SignUp, is LogIn, LogOut -> HttpMethod.POST
        }

    override val requiresAuthentication: Boolean
        get() = when (this) {
            is SignUp, is LogIn -> false
            LogOut -> true
        }

    override val body: ByteArray?
        get() = when (this) {
            is SignUp -> CredentialsApiModel(email.value, password.value).encoded()
            is LogIn -> CredentialsApiModel(email.value, password).encoded()
            LogOut -> null
        }
}

private fun CredentialsApiModel.encoded(): ByteArray = Json.encodeToString(this).toByteArray()
