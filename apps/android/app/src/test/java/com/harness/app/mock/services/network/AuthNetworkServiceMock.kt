package com.harness.app.mock.services.network

import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.model.PendingPasswordReset
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.PendingSecondFactor
import com.harness.app.core.model.PendingVerification
import com.harness.app.core.model.Session
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.services.network.auth.AuthNetworkResult
import com.harness.app.core.services.network.auth.AuthNetworkService
import com.harness.app.core.services.network.auth.PasswordResetNetworkResult
import kotlinx.coroutines.CompletableDeferred

/**
 * Replays fixed results and records each call. When [gate] is set, calls wait for it,
 * so a test can act while a request is in flight. Sign up and log in answer with [result]
 * (a session by default); verify answers with [sessionResult].
 */
internal class AuthNetworkServiceMock(
    private val sessionResult: Result<Session> = Result.success(Session("tok_abc123", "ada@example.com")),
    private val logOutResult: Result<Unit> = Result.success(Unit),
    private val result: Result<AuthNetworkResult> = sessionResult.map { AuthNetworkResult.SignedIn(it) },
    private val resendResult: Result<Unit> = Result.success(Unit),
    var requestResetResult: Result<PendingPasswordReset> = Result.success(pendingReset),
    private val resetResult: Result<PasswordResetNetworkResult> = sessionResult.map { PasswordResetNetworkResult.SignedIn(it) },
) : AuthNetworkService {
    private val recordedCalls = mutableListOf<Call>()
    val calls: List<Call> get() = recordedCalls
    var gate: CompletableDeferred<Unit>? = null

    /** Fails the second-factor calls (email code send and verify, handoff) with it when set. */
    var secondFactorError: AuthError? = null

    /** Runs when a log out call starts, so a test can record the order of calls across mocks. */
    var onLogOut: (() -> Unit)? = null

    sealed interface Call {
        data class SignUp(val email: String, val password: String) : Call
        data class LogIn(val email: String, val password: String) : Call
        data class Verify(val token: String, val code: String) : Call
        data class ResendVerification(val token: String) : Call
        data class RequestPasswordReset(val email: String) : Call
        data class ResetPassword(val token: String, val code: String, val newPassword: String) : Call
        data class SendSecondFactorEmailCode(val token: String) : Call
        data class VerifySecondFactorEmailCode(val token: String, val code: String) : Call
        data class CheckSecondFactor(val token: String) : Call
        data class ExchangeHandoff(val token: String, val handoffCode: String) : Call
        data object LogOut : Call
    }

    override suspend fun signUp(email: Email, password: Password): AuthNetworkResult {
        recordedCalls += Call.SignUp(email.value, password.value)
        gate?.await()
        return result.getOrThrow()
    }

    override suspend fun logIn(email: Email, password: String): AuthNetworkResult {
        recordedCalls += Call.LogIn(email.value, password)
        gate?.await()
        return result.getOrThrow()
    }

    override suspend fun verify(verificationToken: String, code: VerificationCode): Session {
        recordedCalls += Call.Verify(verificationToken, code.value)
        gate?.await()
        return sessionResult.getOrThrow()
    }

    override suspend fun resendVerification(verificationToken: String) {
        recordedCalls += Call.ResendVerification(verificationToken)
        gate?.await()
        resendResult.getOrThrow()
    }

    override suspend fun requestPasswordReset(email: Email): PendingPasswordReset {
        recordedCalls += Call.RequestPasswordReset(email.value)
        gate?.await()
        return requestResetResult.getOrThrow()
    }

    override suspend fun resetPassword(resetToken: String, code: VerificationCode, newPassword: Password): PasswordResetNetworkResult {
        recordedCalls += Call.ResetPassword(resetToken, code.value, newPassword.value)
        gate?.await()
        return resetResult.getOrThrow()
    }

    override suspend fun sendSecondFactorEmailCode(secondFactorToken: String) {
        recordedCalls += Call.SendSecondFactorEmailCode(secondFactorToken)
        gate?.await()
        secondFactorError?.let { throw it }
    }

    override suspend fun verifySecondFactorEmailCode(secondFactorToken: String, code: VerificationCode): Session {
        recordedCalls += Call.VerifySecondFactorEmailCode(secondFactorToken, code.value)
        gate?.await()
        secondFactorError?.let { throw it }
        return sessionResult.getOrThrow()
    }

    override suspend fun exchangeHandoff(secondFactorToken: String, handoffCode: String): Session {
        recordedCalls += Call.ExchangeHandoff(secondFactorToken, handoffCode)
        gate?.await()
        secondFactorError?.let { throw it }
        return sessionResult.getOrThrow()
    }

    override suspend fun checkSecondFactor(secondFactorToken: String) {
        recordedCalls += Call.CheckSecondFactor(secondFactorToken)
        gate?.await()
        secondFactorError?.let { throw it }
    }

    override suspend fun logOut() {
        onLogOut?.invoke()
        recordedCalls += Call.LogOut
        gate?.await()
        logOutResult.getOrThrow()
    }

    companion object {
        val pending = PendingVerification(email = "ada@example.com", token = "vtok_abc123")
        val pendingReset = PendingPasswordReset(email = "ada@example.com", token = "rtok_abc123")
        val pendingSecondFactor = PendingSecondFactor(token = "sftok_abc123")
    }
}
