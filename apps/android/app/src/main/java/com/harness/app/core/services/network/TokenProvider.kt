package com.harness.app.core.services.network

/** Supplies the Bearer token the client adds to authenticated endpoints (D48). */
internal interface TokenProvider {
    /** `null` when there is no session; throws when the token cannot be read. */
    suspend fun token(): String?
}
