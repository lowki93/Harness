package com.harness.app.mock.services.network

import com.harness.app.core.services.network.ApiClient
import com.harness.app.core.services.network.Endpoint

/** Records every endpoint and replays a fixed [Result], so network services are tested without HTTP. */
internal class ApiClientMock(private val result: Result<ByteArray>) : ApiClient {
    private val recordedEndpoints = mutableListOf<Endpoint>()
    val endpoints: List<Endpoint> get() = recordedEndpoints

    constructor(body: ByteArray = ByteArray(0)) : this(Result.success(body))

    override suspend fun send(endpoint: Endpoint): ByteArray {
        recordedEndpoints += endpoint
        return result.getOrThrow()
    }
}
