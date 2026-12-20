package com.harness.app.app.auth

/** The links of the signed-out flow; [code] is six digits (D26). */
internal sealed interface AuthLink {
    data class VerifyEmail(val code: String) : AuthLink
    data class ResetPassword(val code: String) : AuthLink

    /**
     * `harness://second-factor?code=…`: the passkey page handed the browser back to the app (D26). [code] is exchanged, with the token the app holds, for
     * a session; it never prints, since the code alone is not a secret worth logging. Ignored when no second-factor step is pending.
     */
    data class SecondFactorHandoff(val code: String) : AuthLink {
        override fun toString(): String = "SecondFactorHandoff(code=redacted)"
    }

    /** A `/code-link/` URL whose code is not six digits: no code is filled in (AC7). [flow] is the one its path names, `null` when unknown. */
    data class Malformed(val flow: Flow?) : AuthLink {
        enum class Flow { VerifyEmail, ResetPassword }
    }
}
