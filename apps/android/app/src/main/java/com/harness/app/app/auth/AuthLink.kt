package com.harness.app.app.auth

/** The links of the signed-out flow; [code] is six digits (D26). */
internal sealed interface AuthLink {
    data class VerifyEmail(val code: String) : AuthLink
    data class ResetPassword(val code: String) : AuthLink
}
