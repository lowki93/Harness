package com.harness.app.core.services.network

import java.net.URL

/** [body] is sent as is; [headers] are set on the connection. */
internal class HttpRequest(
    val url: URL,
    val method: HttpMethod,
    val headers: Map<String, String> = emptyMap(),
    val body: ByteArray? = null,
)

/** [body] is the response body, or the error body on a non-2xx status. */
internal class HttpResponse(val statusCode: Int, val body: ByteArray)

/** Seam over `HttpURLConnection` so the API client can be tested without real requests. */
internal interface HttpSession {
    /** Throws `IOException` (including `SocketTimeoutException`) on transport failure. */
    suspend fun execute(request: HttpRequest): HttpResponse
}
