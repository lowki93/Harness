package com.harness.app.mock.services.network

import com.harness.app.core.services.network.ApiClient
import com.harness.app.core.services.network.Endpoint
import com.harness.app.core.services.network.HttpResponse

/** Records every endpoint and replays a fixed [Result] with a fixed [statusCode], so network services are tested without HTTP. */
internal class ApiClientMock(private val result: Result<ByteArray>, private val statusCode: Int = 200) : ApiClient {
    private val recordedEndpoints = mutableListOf<Endpoint>()
    val endpoints: List<Endpoint> get() = recordedEndpoints

    constructor(body: ByteArray = ByteArray(0), statusCode: Int = 200) : this(Result.success(body), statusCode)

    override suspend fun sendForResponse(endpoint: Endpoint): HttpResponse {
        recordedEndpoints += endpoint
        return HttpResponse(statusCode, result.getOrThrow())
    }
}
