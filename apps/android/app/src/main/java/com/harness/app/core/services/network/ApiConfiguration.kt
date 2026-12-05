package com.harness.app.core.services.network

/** [baseUrl] has no trailing slash and may carry a path prefix (`/api`); endpoint paths start with a slash. Read on every request. */
internal class ApiConfiguration(private val baseUrlProvider: () -> String) {
    constructor(baseUrl: String) : this({ baseUrl })

    val baseUrl: String get() = baseUrlProvider()
}
