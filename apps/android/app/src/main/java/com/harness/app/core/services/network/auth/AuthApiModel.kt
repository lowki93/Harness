package com.harness.app.core.services.network.auth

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
