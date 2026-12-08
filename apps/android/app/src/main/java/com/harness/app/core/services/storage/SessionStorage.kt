package com.harness.app.core.services.storage

import com.harness.app.core.model.Profile
import com.harness.app.core.model.Session
import com.harness.app.core.model.SessionState
import com.harness.app.core.model.User
import com.harness.app.core.services.network.TokenProvider
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/** Persists the current session across launches. */
internal interface SessionStorage {
    /**
     * `null` when nothing, half a session or a token that can never be decrypted again is stored (the last two are
     * removed); throws when the token cannot be read for now, without touching it.
     */
    suspend fun load(): Session?

    suspend fun save(session: Session)

    /** Saves only when no save or clear happened since [ifGenerationIs] was read; returns whether it saved. */
    suspend fun save(session: Session, ifGenerationIs: Int): Boolean

    /**
     * Replaces the stored email and publishes the signed-in user, keeping the token and the generation: the session
     * is the same one, so a stream opened with it stays valid. Does nothing and returns `false` when a save or clear
     * happened since [ifGenerationIs] was read, or when no session is stored.
     */
    suspend fun updateEmail(email: String, ifGenerationIs: Int): Boolean

    suspend fun clear()

    /** Clears only when no save or clear happened since [ifGenerationIs] was read; returns whether it cleared. */
    suspend fun clear(ifGenerationIs: Int): Boolean

    /** Bumped on every save and clear (not on [updateEmail]), so a caller can tell its session was replaced or removed meanwhile (D16, D57). */
    suspend fun generation(): Int

    /**
     * The session state, loaded on the first call (`null` before), then updated on every save and clear (D59).
     * A transient token read error falls back to the stored email, so it never signs the user out (D44).
     * Being a `StateFlow`, an unchanged state is never emitted twice.
     */
    suspend fun states(): StateFlow<SessionState?>

    /**
     * The signed-in user's profile, the one local source screens observe (D22): `null` until a profile is saved and
     * again after [clear]. In memory only, never persisted. Being a `StateFlow`, an unchanged profile is never emitted twice.
     */
    fun profileStates(): StateFlow<Profile?>

    /**
     * Publishes [profile] only when no save or clear happened since [ifGenerationIs] was read; returns whether it did.
     * A late answer never outlives its session, even when another user signed in meanwhile (D22).
     */
    suspend fun saveProfile(profile: Profile, ifGenerationIs: Int): Boolean
}

/**
 * Token AES-GCM encrypted by [cipher] (an Android Keystore key in the app) and the email beside it in plain
 * preferences (D16, D21). A [Mutex] serialises every access, the Kotlin equivalent of the iOS storage actor (D49, D61).
 * It is also the [TokenProvider] of the API client, so there is one owner of the token (D48).
 */
internal class KeystoreSessionStorage(
    private val store: KeyValueStore,
    private val cipher: TokenCipher,
    private val dispatcher: CoroutineDispatcher,
) : SessionStorage, TokenProvider {

    private val mutex = Mutex()
    private var currentGeneration = 0

    /** Set while a clear's commit has failed: the session left on disk is never read again by this process. */
    private var isClearPending = false
    private val state = MutableStateFlow<SessionState?>(null)
    private val profileState = MutableStateFlow<Profile?>(null)

    override suspend fun load(): Session? = mutex.withLock { loadLocked() }

    override suspend fun save(session: Session) = mutex.withLock { saveLocked(session) }

    override suspend fun save(session: Session, ifGenerationIs: Int): Boolean = mutex.withLock {
        if (currentGeneration != ifGenerationIs) return@withLock false
        saveLocked(session)
        true
    }

    override suspend fun updateEmail(email: String, ifGenerationIs: Int): Boolean = mutex.withLock {
        if (currentGeneration != ifGenerationIs || isClearPending) return@withLock false
        withContext(dispatcher) {
            if (store.string(TOKEN_KEY) == null) return@withContext false
            store.write(mapOf(EMAIL_KEY to email))
            true
        }.also { written -> if (written) state.value = SessionState.SignedIn(User(email)) }
    }

    override suspend fun clear() = mutex.withLock { clearLocked() }

    override suspend fun clear(ifGenerationIs: Int): Boolean = mutex.withLock {
        if (currentGeneration != ifGenerationIs) return@withLock false
        clearLocked()
        true
    }

    override suspend fun generation(): Int = mutex.withLock { currentGeneration }

    override suspend fun states(): StateFlow<SessionState?> = mutex.withLock {
        if (state.value == null) state.value = currentStateLocked()
        state.asStateFlow()
    }

    override fun profileStates(): StateFlow<Profile?> = profileState.asStateFlow()

    override suspend fun saveProfile(profile: Profile, ifGenerationIs: Int): Boolean = mutex.withLock {
        if (currentGeneration != ifGenerationIs) return@withLock false
        profileState.value = profile
        true
    }

    /** Same rules as [load]: half a session or an unrecoverable token is no token, and is removed. */
    override suspend fun token(): String? = mutex.withLock { loadLocked()?.token }

    private suspend fun loadLocked(): Session? {
        if (isClearPending) {
            // Retry the removal; whatever the outcome, the session that was cleared stays signed out.
            removeLocked()
            return null
        }
        val (sealed, email) = withContext(dispatcher) { store.string(TOKEN_KEY) to store.string(EMAIL_KEY) }
        if (sealed == null || email == null) {
            // Half a session (token or email alone) reads as signed out and is removed.
            if (sealed != null || email != null) clearLocked()
            return null
        }
        // Any other read error propagates untouched: a transient failure never signs the user out.
        return try {
            Session(token = withContext(dispatcher) { cipher.decrypt(sealed) }, email = email)
        } catch (error: UnrecoverableTokenException) {
            // The key is gone or the data corrupt: like a missing item, it reads as signed out and is removed (D44).
            clearLocked()
            null
        }
    }

    /** Encrypts first, so a failed save changes nothing: no write, no generation bump, no new state. */
    private suspend fun saveLocked(session: Session) {
        withContext(dispatcher) {
            val sealed = cipher.encrypt(session.token)
            store.write(mapOf(TOKEN_KEY to sealed, EMAIL_KEY to session.email))
        }
        isClearPending = false
        currentGeneration++
        state.value = SessionState.SignedIn(User(session.email))
    }

    private suspend fun clearLocked() {
        currentGeneration++
        removeLocked()
        profileState.value = null
        state.value = SessionState.SignedOut
    }

    /**
     * Removes the token and email. A failed commit is remembered, so this process never reads that session again and
     * retries on the next read. shortcut: a new process (the next launch) would still restore it.
     */
    private suspend fun removeLocked() {
        isClearPending = true
        try {
            withContext(dispatcher) { store.write(mapOf(TOKEN_KEY to null, EMAIL_KEY to null)) }
            isClearPending = false
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            // Still pending: see above.
        }
    }

    /** A transient read error never signs the user out (D44): fall back to the email kept beside the token. */
    private suspend fun currentStateLocked(): SessionState {
        val email = try {
            loadLocked()?.email
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            withContext(dispatcher) { store.string(EMAIL_KEY) }
        }
        return if (email == null) SessionState.SignedOut else SessionState.SignedIn(User(email))
    }
}

private const val TOKEN_KEY = "session.token"
private const val EMAIL_KEY = "session.email"
