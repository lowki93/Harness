package com.harness.app.mock.repository

import com.harness.app.app.auth.AuthLink
import com.harness.app.core.model.AuthOutcome
import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.model.PendingPasswordReset
import com.harness.app.core.model.PendingVerification
import com.harness.app.core.model.SignOutReason
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.repository.AuthRepository
import com.harness.app.core.repository.LinkInbox
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/**
 * Records each action and replays [result]; [gate] keeps an action in flight until completed.
 * [secondFactorResult] answers the second-factor calls (email code, handoff), [resetOutcome] a password reset that succeeds, [passkeyUrl] the web page of the passkey.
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
    private val resetOutcome: AuthOutcome = AuthOutcome.SignedIn,
    private val secondFactorResult: Result<Unit> = Result.success(Unit),
    override var hasPendingSecondFactor: Boolean = false,
    var passkeyUrl: String? = null,
) : AuthRepository {
    private val mutableLogInNotice = MutableStateFlow<SignOutReason?>(null)
    override val logInNotice: StateFlow<SignOutReason?> = mutableLogInNotice

    /** Drives Log in: a test sets the notice the repository would leave. */
    fun leaveNotice(reason: SignOutReason?) {
        mutableLogInNotice.value = reason
    }

    private val recordedCalls = mutableListOf<Call>()
    val calls: List<Call> get() = recordedCalls
    var gate: CompletableDeferred<Unit>? = null

    /** Drive the screens: a test opens a link, or keeps one for a code screen, on the real inbox. */
    override val links = LinkInbox<AuthLink>()

    sealed interface Call {
        data class SignUp(val email: String, val password: String) : Call
        data class LogIn(val email: String, val password: String) : Call
        data class Verify(val code: String) : Call
        data object ResendVerification : Call
        data class SuggestResetEmail(val email: String) : Call
        data class RequestPasswordReset(val email: String) : Call
        data class ResetPassword(val code: String, val newPassword: String) : Call
        data object DropPasswordReset : Call
        data object CheckSecondFactor : Call
        data object SendSecondFactorEmailCode : Call
        data class VerifySecondFactorEmailCode(val code: String) : Call
        data class CompletePasskey(val handoffCode: String) : Call
        data object DropSecondFactor : Call
        data object ConsumeLogInNotice : Call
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

    override suspend fun resetPassword(code: VerificationCode, newPassword: Password): AuthOutcome {
        recordedCalls += Call.ResetPassword(code.value, newPassword.value)
        gate?.await()
        resetResult.getOrThrow()
        return resetOutcome
    }

    override suspend fun passkeyUrl(): String? = passkeyUrl

    override suspend fun checkSecondFactor() {
        recordedCalls += Call.CheckSecondFactor
        gate?.await()
        secondFactorResult.getOrThrow()
    }

    override suspend fun sendSecondFactorEmailCode() {
        recordedCalls += Call.SendSecondFactorEmailCode
        gate?.await()
        secondFactorResult.getOrThrow()
    }

    override suspend fun verifySecondFactorEmailCode(code: VerificationCode) {
        recordedCalls += Call.VerifySecondFactorEmailCode(code.value)
        gate?.await()
        secondFactorResult.getOrThrow()
    }

    override suspend fun completePasskey(handoffCode: String) {
        recordedCalls += Call.CompletePasskey(handoffCode)
        gate?.await()
        secondFactorResult.getOrThrow()
    }

    override fun dropSecondFactor() {
        recordedCalls += Call.DropSecondFactor
        hasPendingSecondFactor = false
    }

    override fun consumeLogInNotice() {
        recordedCalls += Call.ConsumeLogInNotice
        mutableLogInNotice.value = null
    }

    override fun dropPasswordReset() {
        recordedCalls += Call.DropPasswordReset
    }

    override suspend fun logOut() {
        recordedCalls += Call.LogOut
        gate?.await()
    }
}
