package com.harness.app.core.services.network.event

import com.harness.app.core.services.network.Endpoint
import com.harness.app.core.services.network.HttpMethod

/** The `/v1/events` route. The client adds the Bearer token (D48). */
internal sealed class EventEndpoint : Endpoint {
    /** The live stream (SSE): the current profile first, then one per change (D23), plus a signal per notifications change. */
    data object Events : EventEndpoint()

    override val path: String
        get() = when (this) {
            Events -> "/v1/events"
        }

    override val method: HttpMethod
        get() = when (this) {
            Events -> HttpMethod.GET
        }

    override val headers: Map<String, String>
        get() = mapOf("Accept" to "text/event-stream")

    override val body: ByteArray? get() = null
}
