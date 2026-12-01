package com.harness.app.mock.services.network

import com.harness.app.core.services.network.TokenProvider

/** Replays a fixed [Result] and counts reads, so tests see whether the client asked for the token. */
internal class TokenProviderMock(private val result: Result<String?> = Result.success(null)) : TokenProvider {
    var readCount = 0
        private set

    constructor(token: String?) : this(Result.success(token))

    override suspend fun token(): String? {
        readCount++
        return result.getOrThrow()
    }
}
