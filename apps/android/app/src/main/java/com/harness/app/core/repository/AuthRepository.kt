package com.harness.app.core.repository

import com.harness.app.app.auth.AuthLink
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.AuthOutcome
import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.model.PendingPasswordReset
import com.harness.app.core.model.PendingVerification
import com.harness.app.core.model.Session
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.services.network.auth.AuthNetworkResult
import com.harness.app.core.services.network.auth.AuthNetworkService
import com.harness.app.core.services.storage.SessionStorage
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.withContext

/**
 * The auth actions: sign up and log in save the session, or answer that a code is needed first, log out ends it (D57).
 * The signed-in user comes from the session state of [UserRepository]. Throws [AuthError] only.
 */
internal interface AuthRepository {
    /** The verification the Check your email screen completes: in memory only, so a new process has none (D26, AC19). */
    val pendingVerification: PendingVerification?

    /** The reset the Choose a new password screen completes: in memory only, so a new process has none (D20, AC19). */
    val pendingPasswordReset: PendingPasswordReset?

    /** The email typed on Log in, to prefill Reset your password; empty when none was handed over (D9). */
    val resetEmailSuggestion: String

    /** The links that matched a pending flow, for the code screens to prefill their code (D8, D26). */
    val incomingLinks: Flow<AuthLink>

    /** One element per link that matched no pending flow, kept until a root screen collects it, for the notice (D9). */
    val unmatchedLinks: Flow<Unit>

    /**
     * Hands a code link to the pending flow of its kind: `true` and published on [incomingLinks] when that flow is pending,
     * else `false` and kept on [unmatchedLinks]. The pending flows are untouched either way (AC4, AC5).
     */
    fun open(link: AuthLink): Boolean

    suspend fun signUp(email: Email, password: Password): AuthOutcome
    suspend fun logIn(email: Email, password: String): AuthOutcome

    /** Saves the session on a right code, so the root swaps to signed in. A stale token throws `SignedOut` (D25). */
    suspend fun verify(code: VerificationCode)

    /** Sends a new code; the pending verification is kept. A stale token throws `SignedOut` (D25). */
    suspend fun resendVerification()

    fun suggestResetEmail(email: String)

    /**
     * Asks for a code by email and keeps the answer as the pending reset, replacing an earlier one (resend uses it too).
     * The answer is the same for an unknown email (D6). A failure keeps the earlier pending reset.
     */
    suspend fun requestPasswordReset(email: Email)

    /** Saves the session on a right code, so the root swaps to signed in (D20). No pending reset throws `SignedOut`. */
    suspend fun resetPassword(code: VerificationCode, newPassword: Password)

    /** Back to log in: forgets the pending reset and the suggested email (AC12). */
    fun dropPasswordReset()

    /** Always clears the local session, even when the API call fails or the caller is cancelled (AC11). */
    suspend fun logOut()
}

internal class DefaultAuthRepository(
    private val networkService: AuthNetworkService,
    private val storage: SessionStorage,
) : AuthRepository {

    @Volatile
    override var pendingVerification: PendingVerification? = null
        private set

    @Volatile
    override var pendingPasswordReset: PendingPasswordReset? = null
        private set

    @Volatile
    override var resetEmailSuggestion: String = ""
        private set

    private val incoming = MutableSharedFlow<AuthLink>(extraBufferCapacity = 1, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    private val unmatched = Channel<Unit>(Channel.CONFLATED)

    override val incomingLinks: Flow<AuthLink> = incoming
    override val unmatchedLinks: Flow<Unit> = unmatched.receiveAsFlow()

    override fun open(link: AuthLink): Boolean {
        val isPending = when (link) {
            is AuthLink.VerifyEmail -> pendingVerification != null
            is AuthLink.ResetPassword -> pendingPasswordReset != null
        }
        if (isPending) incoming.tryEmit(link) else unmatched.trySend(Unit)
        return isPending
    }

    override suspend fun signUp(email: Email, password: Password): AuthOutcome = authenticate { networkService.signUp(email, password) }

    override suspend fun logIn(email: Email, password: String): AuthOutcome = authenticate { networkService.logIn(email, password) }

    override suspend fun verify(code: VerificationCode) {
        val pending = pendingVerification ?: throw AuthError.SignedOut
        save { staleAsSignedOut { networkService.verify(pending.token, code) } }
        pendingVerification = null
    }

    override suspend fun resendVerification() {
        val pending = pendingVerification ?: throw AuthError.SignedOut
        staleAsSignedOut { networkService.resendVerification(pending.token) }
    }

    override fun suggestResetEmail(email: String) {
        resetEmailSuggestion = email
    }

    override suspend fun requestPasswordReset(email: Email) {
        pendingPasswordReset = networkService.requestPasswordReset(email)
    }

    override suspend fun resetPassword(code: VerificationCode, newPassword: Password) {
        val pending = pendingPasswordReset ?: throw AuthError.SignedOut
        save { networkService.resetPassword(pending.token, code, newPassword) }
        pendingPasswordReset = null
    }

    override fun dropPasswordReset() {
        pendingPasswordReset = null
        resetEmailSuggestion = ""
    }

    override suspend fun logOut() {
        // The client adds the token, so the API is called before the local session goes (D48).
        // Whatever the outcome, even an unreadable store or a cancelled call, the local session is cleared.
        try {
            if (storage.loadOrNull() != null) {
                try {
                    networkService.logOut()
                } catch (error: AuthError) {
                    // AC11: the local session goes anyway.
                }
            }
        } finally {
            // The screen that asked can go away mid-call (its scope is cancelled): the clear must still run.
            withContext(NonCancellable) { storage.clear() }
        }
    }

    private suspend fun authenticate(request: suspend () -> AuthNetworkResult): AuthOutcome {
        val startedAt = storage.generation()
        return when (val result = request()) {
            is AuthNetworkResult.SignedIn -> {
                store(result.session, startedAt)
                AuthOutcome.SignedIn
            }
            is AuthNetworkResult.VerificationRequired -> {
                pendingVerification = result.verification
                AuthOutcome.VerificationRequired(result.verification.email)
            }
        }
    }

    /** A `401` on verify or resend means the token is stale: the pending verification goes and the caller returns to Log in (D25). */
    private suspend fun <T> staleAsSignedOut(request: suspend () -> T): T = try {
        request()
    } catch (error: AuthError.InvalidCredentials) {
        pendingVerification = null
        throw AuthError.SignedOut
    }

    /**
     * The generation is read before the request, so a log out or another session saved while it is in flight
     * makes the response stale: a stale response is dropped and never signs anyone in (D16).
     */
    private suspend fun save(request: suspend () -> Session) {
        val startedAt = storage.generation()
        store(request(), startedAt)
    }

    private suspend fun store(session: Session, startedAt: Int) {
        try {
            storage.save(session, ifGenerationIs = startedAt)
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            throw AuthError.Unexpected
        }
    }
}

/** `null` when nothing is stored or the store cannot be read. */
private suspend fun SessionStorage.loadOrNull(): Session? = try {
    load()
} catch (error: CancellationException) {
    throw error
} catch (error: Exception) {
    null
}
