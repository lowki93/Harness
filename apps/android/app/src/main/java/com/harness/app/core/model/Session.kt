package com.harness.app.core.model

/** A server session: the bearer token and the email it belongs to. */
internal data class Session(val token: String, val email: String) {
    /** Never prints the token. */
    override fun toString(): String = "Session(email=$email, token=redacted)"
}
