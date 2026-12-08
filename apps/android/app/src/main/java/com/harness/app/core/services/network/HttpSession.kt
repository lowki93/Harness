package com.harness.app.core.services.network

import java.io.IOException
import java.net.URL
import kotlinx.coroutines.flow.Flow

/** [body] is sent as is; [headers] are set on the connection. */
internal class HttpRequest(
    val url: URL,
    val method: HttpMethod,
    val headers: Map<String, String> = emptyMap(),
    val body: ByteArray? = null,
)

/** [body] is the response body, or the error body on a non-2xx status. */
internal class HttpResponse(val statusCode: Int, val body: ByteArray)

/** A streaming request answered with a non-2xx [statusCode]; [body] is the error body. Thrown before any line. */
internal class HttpStatusException(val statusCode: Int, val body: ByteArray) : IOException("HTTP status $statusCode")

/** Seam over `HttpURLConnection` so the API client can be tested without real requests. */
internal interface HttpSession {
    /** Throws `IOException` (including `SocketTimeoutException`) on transport failure. */
    suspend fun execute(request: HttpRequest): HttpResponse

    /**
     * The response lines of a long-lived request (`text/event-stream`), each emitted as it arrives, blank ones included.
     * The read times out after 60 s of silence (the server pings every 25 s), so a dead
     * connection fails with `SocketTimeoutException` instead of hanging. Fails with [HttpStatusException] before the first line
     * on a non-2xx status and with `IOException` on transport failure; cancelling the collector closes the connection.
     */
    fun lines(request: HttpRequest): Flow<String>
}
