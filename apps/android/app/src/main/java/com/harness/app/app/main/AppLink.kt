package com.harness.app.app.main

/** The links of the signed-in flow; [code] is six digits (D26). */
internal sealed interface AppLink {
    /** A tap on a push notification: shows the Notifications tab (D19). */
    data object OpenNotifications : AppLink

    data class ConfirmEmail(val code: String) : AppLink

    /** A `/code-link/email-change` URL whose code is not six digits: no code is filled in (AC7). */
    data object Malformed : AppLink
}
