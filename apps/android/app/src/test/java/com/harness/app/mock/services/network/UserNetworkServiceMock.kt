package com.harness.app.mock.services.network

import com.harness.app.core.model.User
import com.harness.app.core.services.network.user.UserNetworkService
import kotlinx.coroutines.CompletableDeferred

/** Replays a fixed result and counts calls; [gate] holds the call in flight until completed. */
internal class UserNetworkServiceMock(
    private val result: Result<User> = Result.success(User("ada@example.com")),
) : UserNetworkService {
    var callCount = 0
        private set
    var gate: CompletableDeferred<Unit>? = null

    override suspend fun me(): User {
        callCount++
        gate?.await()
        return result.getOrThrow()
    }
}
