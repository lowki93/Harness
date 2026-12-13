package com.harness.app.mock.services.push

import com.harness.app.core.services.push.PushAvailability

/** A fixed answer: push [isAvailable] or not, and the [token] it hands out (`null` when none could be read). */
internal class PushAvailabilityMock(
    override val isAvailable: Boolean = true,
    private val token: String? = "fcm_tok_1",
) : PushAvailability {
    override suspend fun token(): String? = token

    var deletedTokens = 0
        private set

    override suspend fun deleteToken() {
        deletedTokens++
    }
}
