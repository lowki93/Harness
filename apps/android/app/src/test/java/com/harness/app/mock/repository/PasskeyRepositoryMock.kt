package com.harness.app.mock.repository

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.TwoFactorStatus
import com.harness.app.core.repository.PasskeyRepository
import kotlinx.coroutines.CompletableDeferred

/** [twoFactor] answers the status, failing with [actionError] when set; every call is recorded in [calls]; [gate] keeps one in flight. */
internal class PasskeyRepositoryMock(
    var twoFactor: TwoFactorStatus = TwoFactorStatus(passkeyCount = 0),
    var actionError: AuthError? = null,
) : PasskeyRepository {
    private val recordedCalls = mutableListOf<Call>()
    val calls: List<Call> get() = recordedCalls
    var gate: CompletableDeferred<Unit>? = null

    sealed interface Call {
        data object TwoFactorStatus : Call
    }

    override suspend fun twoFactorStatus(): TwoFactorStatus {
        recordedCalls += Call.TwoFactorStatus
        gate?.await()
        actionError?.let { throw it }
        return twoFactor
    }
}
