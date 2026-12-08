package com.harness.app.mock.repository

import com.harness.app.app.auth.AuthLink
import com.harness.app.core.model.AuthOutcome
import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.model.PendingPasswordReset
import com.harness.app.core.model.PendingVerification
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.repository.AuthRepository
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow

/**
 * Records each action and replays [result]; [gate] keeps an action in flight until completed.
 * Sign up and log in answer with [outcome]; every action but log out fails with [result] when it is a failure, except verify which uses [verifyResult] [requestResult] for requesting a password reset and [resetResult] for resetting it.
 */
internal class AuthRepositoryMock(
    private val result: Result<Unit> = Result.success(Unit),
    private val outcome: AuthOutcome = AuthOutcome.SignedIn,
    private val verifyResult: Result<Unit> = result,
    override val pendingVerification: PendingVerification? = null,
    override val pendingPasswordReset: PendingPasswordReset? = null,
    override var resetEmailSuggestion: String = "",
    private val requestResult: Result<Unit> = Result.success(Unit),
    private val resetResult: Result<Unit> = Result.success(Unit),
) : AuthRepository {
    private val recordedCalls = mutableListOf<Call>()
    val calls: List<Call> get() = recordedCalls
    var gate: CompletableDeferred<Unit>? = null

    /** Drive the screens: a test emits a link a pending flow matched, or one that matched none. */
    val incoming = MutableSharedFlow<AuthLink>(extraBufferCapacity = 1)
    val unmatched = MutableSharedFlow<Unit>(extraBufferCapacity = 1)
    override val incomingLinks: Flow<AuthLink> = incoming
    override val unmatchedLinks: Flow<Unit> = unmatched

    override fun open(link: AuthLink): Boolean {
        recordedCalls += Call.Open(link)
        return true
    }

    sealed interface Call {
        data class Open(val link: AuthLink) : Call
        data class SignUp(val email: String, val password: String) : Call
        data class LogIn(val email: String, val password: String) : Call
        data class Verify(val code: String) : Call
        data object ResendVerification : Call
        data class SuggestResetEmail(val email: String) : Call
        data class RequestPasswordReset(val email: String) : Call
        data class ResetPassword(val code: String, val newPassword: String) : Call
        data object DropPasswordReset : Call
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

    override fun suggestResetEmail(email: String) {
        recordedCalls += Call.SuggestResetEmail(email)
        resetEmailSuggestion = email
    }

    override suspend fun requestPasswordReset(email: Email) {
        recordedCalls += Call.RequestPasswordReset(email.value)
        gate?.await()
        requestResult.getOrThrow()
    }

    override suspend fun resetPassword(code: VerificationCode, newPassword: Password) {
        recordedCalls += Call.ResetPassword(code.value, newPassword.value)
        gate?.await()
        resetResult.getOrThrow()
    }

    override fun dropPasswordReset() {
        recordedCalls += Call.DropPasswordReset
    }

    override suspend fun logOut() {
        recordedCalls += Call.LogOut
        gate?.await()
    }
}
