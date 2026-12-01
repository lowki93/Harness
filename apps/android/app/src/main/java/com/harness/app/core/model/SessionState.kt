package com.harness.app.core.model

/** Whether a user is signed in on this device; drives which flow the root shows (D59, D61). */
internal sealed interface SessionState {
    data object SignedOut : SessionState

    data class SignedIn(val user: User) : SessionState
}
