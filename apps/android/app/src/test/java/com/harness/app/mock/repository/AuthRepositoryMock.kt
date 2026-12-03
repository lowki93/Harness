package com.harness.app.mock.repository

import com.harness.app.core.model.AuthOutcome
import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.model.PendingVerification
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.repository.AuthRepository
import kotlinx.coroutines.CompletableDeferred

/**
 * Records each action and replays [result]; [gate] keeps an action in flight until completed.
 * Sign up and log in answer with [outcome]; every action but log out fails with [result] when it is a failure, except verify which uses [verifyResult].
 */
internal class AuthRepositoryMock(
    private val result: Result<Unit> = Result.success(Unit),
    private val outcome: AuthOutcome = AuthOutcome.SignedIn,
    private val verifyResult: Result<Unit> = result,
    override val pendingVerification: PendingVerification? = null,
) : AuthRepository {
    private val recordedCalls = mutableListOf<Call>()
    val calls: List<Call> get() = recordedCalls
    var gate: CompletableDeferred<Unit>? = null

    sealed interface Call {
        data class SignUp(val email: String, val password: String) : Call
        data class LogIn(val email: String, val password: String) : Call
        data class Verify(val code: String) : Call
        data object ResendVerification : Call
        data object LogOut : Call
    }

    override suspend fun signUp(email: Email, password: Password): AuthOutcome {
        recordedCalls += Call.SignUp(email.value, password.value)
        gate?.await()
        result.getOrThrow()
        return outcome
    }

    override suspend fun logIn(email: Email, password: String): AuthOutcome {
        recordedCalls += Call.LogIn(email.value, password)
        gate?.await()
        result.getOrThrow()
        return outcome
    }

    override suspend fun verify(code: VerificationCode) {
        recordedCalls += Call.Verify(code.value)
        gate?.await()
        verifyResult.getOrThrow()
    }

    override suspend fun resendVerification() {
        recordedCalls += Call.ResendVerification
        gate?.await()
        result.getOrThrow()
    }

    override suspend fun logOut() {
        recordedCalls += Call.LogOut
        gate?.await()
    }
}
