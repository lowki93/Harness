package com.harness.app.core.services.network.session

import com.harness.app.core.services.network.Endpoint
import com.harness.app.core.services.network.HttpMethod

/** The `/v1/sessions` routes: the User's signed-in devices. The client adds the Bearer token (D48). */
internal sealed class SessionEndpoint : Endpoint {
    /** The signed-in devices, this one first. */
    data object Sessions : SessionEndpoint()

    class LogOut(val id: String) : SessionEndpoint()

    data object LogOutOthers : SessionEndpoint()

    override val path: String
        get() = when (this) {
            Sessions -> "/v1/sessions"
            is LogOut -> "/v1/sessions/$id/log-out"
            LogOutOthers -> "/v1/sessions/log-out-others"
        }

    override val method: HttpMethod
        get() = when (this) {
            Sessions -> HttpMethod.GET
            is LogOut, LogOutOthers -> HttpMethod.POST
        }

    override val body: ByteArray? get() = null
}
