package com.harness.app.core.services.network.passkey

import com.harness.app.core.services.network.Endpoint
import com.harness.app.core.services.network.HttpMethod

/** The `/v1/passkeys` routes. The client adds the Bearer token (D48). */
internal sealed class PasskeyEndpoint : Endpoint {
    /** The User's passkeys: the app only counts them, the web manages them (D18). */
    data object Passkeys : PasskeyEndpoint()

    override val path: String
        get() = when (this) {
            Passkeys -> "/v1/passkeys"
        }

    override val method: HttpMethod
        get() = when (this) {
            Passkeys -> HttpMethod.GET
        }

    override val body: ByteArray? get() = null
}
