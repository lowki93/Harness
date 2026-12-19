package com.harness.app.core.model

/** Whether the User's second factor is on: it is as soon as one passkey is registered (D3). The app only reads it, the web manages passkeys (D18). */
internal data class TwoFactorStatus(val passkeyCount: Int) {
    val isEnabled: Boolean get() = passkeyCount > 0
}
