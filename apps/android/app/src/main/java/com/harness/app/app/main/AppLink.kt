package com.harness.app.app.main

/** The links of the signed-in flow; [code] is six digits (D26). */
internal sealed interface AppLink {
    data class ConfirmEmail(val code: String) : AppLink
}
