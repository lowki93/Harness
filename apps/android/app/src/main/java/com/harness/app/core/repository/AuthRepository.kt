package com.harness.app.core.repository

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.AuthOutcome
import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.model.PendingVerification
import com.harness.app.core.model.Session
import com.harness.app.core.model.VerificationCode
import com.harness.app.core.services.network.auth.AuthNetworkResult
import com.harness.app.core.services.network.auth.AuthNetworkService
import com.harness.app.core.services.storage.SessionStorage
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.withContext

/**
 * The auth actions: sign up and log in save the session, or answer that a code is needed first, log out ends it (D57).
 * The signed-in user comes from the session state of [UserRepository]. Throws [AuthError] only.
 */
internal interface AuthRepository {
    /** The verification the Check your email screen completes: in memory only, so a new process has none (D26, AC19). */
    val pendingVerification: PendingVerification?

    suspend fun signUp(email: Email, password: Password): AuthOutcome
    suspend fun logIn(email: Email, password: String): AuthOutcome

    /** Saves the session on a right code, so the root swaps to signed in. A stale token throws `SignedOut` (D25). */
    suspend fun verify(code: VerificationCode)

    /** Sends a new code; the pending verification is kept. A stale token throws `SignedOut` (D25). */
    suspend fun resendVerification()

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
