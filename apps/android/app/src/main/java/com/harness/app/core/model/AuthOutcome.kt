package com.harness.app.core.model

/**
 * Sign-up or log-in answered with a verification token instead of a session (D19, D24): the email to show and the
 * secret that binds the code screen to the current password. Kept in memory only (D26); never prints the token.
 */
internal data class PendingVerification(val email: String, val token: String) {
    override fun toString(): String = "PendingVerification(email=$email, token=redacted)"
}

/** What sign up and log in lead to: a saved session, or a code to type first (D30). */
internal sealed interface AuthOutcome {
    /** The session is saved; the session state swaps the root, so no navigation is needed. */
    data object SignedIn : AuthOutcome

    /** No session: the Check your email screen shows [email], backed by the repository's pending verification. */
    data class VerificationRequired(val email: String) : AuthOutcome
}
