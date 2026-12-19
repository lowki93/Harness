package com.harness.app.core.model

/**
 * Sign-up or log-in answered with a verification token instead of a session (D19, D24): the email to show and the
 * secret that binds the code screen to the current password. Kept in memory only (D26); never prints the token.
 */
internal data class PendingVerification(val email: String, val token: String) {
    override fun toString(): String = "PendingVerification(email=$email, token=redacted)"
}

/**
 * A password reset was requested (D20): the email to show and the secret that binds the code screen to that request.
 * Kept in memory only, so a new process has none (AC19); never prints the token.
 */
internal data class PendingPasswordReset(val email: String, val token: String) {
    override fun toString(): String = "PendingPasswordReset(email=$email, token=redacted)"
}

/**
 * Log in answered that the password was right but a second factor is needed (D14): the secret that binds the second-factor
 * step to this log in. Kept in memory only (D26); never prints the token.
 */
internal data class PendingSecondFactor(val token: String) {
    override fun toString(): String = "PendingSecondFactor(token=redacted)"
}

/** What sign up, log in and the password reset lead to: a saved session, a code or second factor to give first, or a changed password (D30). */
internal sealed interface AuthOutcome {
    /** The session is saved; the session state swaps the root, so no navigation is needed. */
    data object SignedIn : AuthOutcome

    /** No session: the Check your email screen shows [email], backed by the repository's pending verification. */
    data class VerificationRequired(val email: String) : AuthOutcome

    /** No session: the second-factor screen asks for a passkey or an emailed code, backed by the repository's pending step (D14). */
    data object SecondFactorRequired : AuthOutcome

    /** A password reset of a User with two-factor: the password changed, no session was opened, Log in says so (D10, D27). */
    data object PasswordChanged : AuthOutcome
}
