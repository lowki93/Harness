package com.harness.app.core.services.network

/** [baseUrl] has no trailing slash and may carry a path prefix (`/api`); endpoint paths start with a slash. Read on every request. */
internal class ApiConfiguration(private val baseUrlProvider: suspend () -> String) {
    constructor(baseUrl: String) : this({ baseUrl })

    suspend fun baseUrl(): String = baseUrlProvider()
}
