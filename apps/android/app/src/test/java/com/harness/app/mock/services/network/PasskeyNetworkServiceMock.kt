package com.harness.app.mock.services.network

import com.harness.app.core.model.TwoFactorStatus
import com.harness.app.core.services.network.passkey.PasskeyNetworkService
import kotlinx.coroutines.CompletableDeferred

/** Replays [twoFactorResult] and records every call in [calls]; [gate] holds a call in flight until completed. */
internal class PasskeyNetworkServiceMock(
    private val twoFactorResult: Result<TwoFactorStatus> = Result.success(TwoFactorStatus(passkeyCount = 0)),
) : PasskeyNetworkService {
    private val recordedCalls = mutableListOf<Call>()
    val calls: List<Call> get() = recordedCalls
    var gate: CompletableDeferred<Unit>? = null

    sealed interface Call {
        data object TwoFactorStatus : Call
    }

    override suspend fun twoFactorStatus(): TwoFactorStatus {
        recordedCalls += Call.TwoFactorStatus
        gate?.await()
        return twoFactorResult.getOrThrow()
    }
}
