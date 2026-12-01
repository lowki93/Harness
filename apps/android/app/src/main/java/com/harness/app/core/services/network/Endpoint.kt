package com.harness.app.core.services.network

/** Describes one API call. Declare one sealed class or enum per resource that implements it. */
internal interface Endpoint {
    val path: String
    val method: HttpMethod get() = HttpMethod.GET
    val queryItems: List<Pair<String, String>> get() = emptyList()

    /** Extra headers. `Authorization` is never taken from here: the client sets it (D48). */
    val headers: Map<String, String> get() = emptyMap()

    /** JSON body, already encoded. The client adds `Content-Type: application/json` when it is set. */
    val body: ByteArray? get() = null

    /** Whether the client sets `Authorization: Bearer <token>` from its [TokenProvider]. Authenticated by default. */
    val requiresAuthentication: Boolean get() = true
}
