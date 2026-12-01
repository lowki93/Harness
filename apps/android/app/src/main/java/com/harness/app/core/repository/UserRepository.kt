package com.harness.app.core.repository

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.SessionState
import com.harness.app.core.model.SignOutReason
import com.harness.app.core.model.User
import com.harness.app.core.services.network.user.UserNetworkService
import com.harness.app.core.services.storage.SessionStorage
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** The signed-in user, checked against the API, and the session state that carries it (D57, D59). */
internal interface UserRepository {
    /** The session state: `null` until loaded, then signed in on save and signed out on clear (D59). */
    suspend fun sessionStates(): StateFlow<SessionState?>

    /**
     * Checks the stored session against `GET /v1/users/me` and returns the user. Throws [AuthError] only.
     * An expired or rejected session is cleared; a transport error keeps it.
     */
    suspend fun refreshCurrentUser(): User

    /** Why the last refresh ended the session, once: the next call returns `null` (D58). */
    suspend fun consumeSignOutReason(): SignOutReason?

    /**
     * `true` for the first caller in this process only: the first session state it sees was restored at launch
     * (D60). A later activity in the same process gets `false`, so it never checks the session again.
     */
    suspend fun claimLaunchCheck(): Boolean
}

internal class DefaultUserRepository(
    private val networkService: UserNetworkService,
    private val storage: SessionStorage,
) : UserRepository {

    /** Guards [signOutReason], so Log in reads it only once a refresh that ends the session has settled. */
    private val mutex = Mutex()

    /** Kept in memory only: it is not a stored fact, just a message for the next Log in screen. */
    private var signOutReason: SignOutReason? = null

    /** One repository per process (`AppDependencies`), so this outlives every activity. */
    private val isLaunchClaimed = AtomicBoolean(false)

    override suspend fun sessionStates(): StateFlow<SessionState?> = storage.states()

    override suspend fun refreshCurrentUser(): User {
        // Read before the first load, so a log out and log in during the call make this refresh stale (D16).
        val startedAt = storage.generation()
        val stored = try {
            storage.load()
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            // Like a transport error: the session stays and the user stays signed in.
            throw AuthError.Transport
        }
        if (stored == null) throw AuthError.SignedOut
        try {
            return networkService.me()
        } catch (error: AuthError) {
            when (error) {
                AuthError.SessionExpired -> endSession(startedAt, SignOutReason.SessionExpired)
                // A silent sign-out records nothing.
                AuthError.SignedOut -> endSession(startedAt, reason = null)
                else -> Unit
            }
            throw error
        }
    }

    override suspend fun claimLaunchCheck(): Boolean = !isLaunchClaimed.getAndSet(true)

    override suspend fun consumeSignOutReason(): SignOutReason? = mutex.withLock {
        signOutReason.also { signOutReason = null }
    }

    /**
     * The reason is recorded before the clear publishes signed out, so Log in finds it whenever it asks (D58),
     * and is rolled back when the session changed meanwhile: only a refresh that really ended the session explains it.
     */
    private suspend fun endSession(generation: Int, reason: SignOutReason?) = mutex.withLock {
        val previous = signOutReason
        if (reason != null) signOutReason = reason
        if (!storage.clear(ifGenerationIs = generation)) signOutReason = previous
    }
}
