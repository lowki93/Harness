package com.harness.app.app.auth

/** The links of the signed-out flow; [code] is six digits (D26). */
internal sealed interface AuthLink {
    data class VerifyEmail(val code: String) : AuthLink
    data class ResetPassword(val code: String) : AuthLink

    /** A `/code-link/` URL whose code is not six digits: no code is filled in (AC7). [flow] is the one its path names, `null` when unknown. */
    data class Malformed(val flow: Flow?) : AuthLink {
        enum class Flow { VerifyEmail, ResetPassword }
    }
}
