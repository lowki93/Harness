package com.harness.app.core.repository

import com.harness.app.core.model.AuthError
import com.harness.app.core.model.Email
import com.harness.app.core.model.Password
import com.harness.app.core.model.Session
import com.harness.app.core.services.network.auth.AuthNetworkService
import com.harness.app.core.services.storage.SessionStorage
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.withContext

/**
 * The auth actions: sign up and log in save the session and return nothing, log out ends it (D57).
 * The signed-in user comes from the session state of [UserRepository]. Throws [AuthError] only.
 */
internal interface AuthRepository {
    suspend fun signUp(email: Email, password: Password)
    suspend fun logIn(email: Email, password: String)

    /** Always clears the local session, even when the API call fails or the caller is cancelled (AC11). */
    suspend fun logOut()
}

internal class DefaultAuthRepository(
    private val networkService: AuthNetworkService,
    private val storage: SessionStorage,
) : AuthRepository {

    override suspend fun signUp(email: Email, password: Password) = save { networkService.signUp(email, password) }

    override suspend fun logIn(email: Email, password: String) = save { networkService.logIn(email, password) }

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

    /**
     * The generation is read before the request, so a log out or another session saved while it is in flight
     * makes the response stale: a stale response is dropped and never signs anyone in (D16).
     */
    private suspend fun save(request: suspend () -> Session) {
        val startedAt = storage.generation()
        val session = request()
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
