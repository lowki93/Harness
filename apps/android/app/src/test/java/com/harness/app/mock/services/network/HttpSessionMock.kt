package com.harness.app.mock.services.network

import com.harness.app.core.services.network.HttpRequest
import com.harness.app.core.services.network.HttpResponse
import com.harness.app.core.services.network.HttpSession
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emptyFlow

/** Records every request and replays a fixed [Result], so the API client is tested without a network. */
internal class HttpSessionMock(private val result: Result<HttpResponse>) : HttpSession {
    private val recordedRequests = mutableListOf<HttpRequest>()
    val requests: List<HttpRequest> get() = recordedRequests

    constructor(statusCode: Int, body: ByteArray = ByteArray(0)) :
        this(Result.success(HttpResponse(statusCode, body)))

    /** What [lines] replays; a flow that throws `HttpStatusException` plays a non-2xx answer. */
    var linesFlow: Flow<String> = emptyFlow()

    override fun lines(request: HttpRequest): Flow<String> {
        recordedRequests += request
        return linesFlow
    }

    override suspend fun execute(request: HttpRequest): HttpResponse {
        recordedRequests += request
        return result.getOrThrow()
    }
}
