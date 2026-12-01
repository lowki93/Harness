package com.harness.app.core.services.network.user

import com.harness.app.core.services.network.Endpoint

/** The `/v1/users` routes. The client adds the Bearer token (D48). */
internal sealed class UserEndpoint : Endpoint {
    data object Me : UserEndpoint()

    override val path: String
        get() = when (this) {
            Me -> "/v1/users/me"
        }
}
