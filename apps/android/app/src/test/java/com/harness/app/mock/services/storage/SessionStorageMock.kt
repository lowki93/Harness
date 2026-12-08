package com.harness.app.mock.services.storage

import com.harness.app.core.model.Profile
import com.harness.app.core.model.Session
import com.harness.app.core.model.SessionState
import com.harness.app.core.model.User
import com.harness.app.core.services.storage.SessionStorage
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** In-memory storage with the real generation and state rules; [loadError] and [saveError] simulate failures. */
internal class SessionStorageMock(initial: Session? = null) : SessionStorage {
    var session: Session? = initial
        private set
    var loadError: Exception? = null
    var saveError: Exception? = null
    var clearError: Exception? = null

    /** Runs when a clear starts, so a test can record what else was true at that moment. */
    var onClear: (() -> Unit)? = null
    var clearCount = 0
        private set
    private var currentGeneration = 0
    private val state = MutableStateFlow<SessionState?>(null)
    private val profile = MutableStateFlow<Profile?>(null)

    override suspend fun load(): Session? {
        loadError?.let { throw it }
        return session
    }

    override suspend fun save(session: Session) {
        saveError?.let { throw it }
        this.session = session
        currentGeneration++
        state.value = SessionState.SignedIn(User(session.email))
    }

    override suspend fun save(session: Session, ifGenerationIs: Int): Boolean {
        if (currentGeneration != ifGenerationIs) return false
        save(session)
        return true
    }

    override suspend fun updateEmail(email: String, ifGenerationIs: Int): Boolean {
        if (currentGeneration != ifGenerationIs) return false
        val current = session ?: return false
        session = current.copy(email = email)
        state.value = SessionState.SignedIn(User(email))
        return true
    }

    override suspend fun clear() {
        // Like the real storage (a mutex and a dispatcher switch), a cancelled caller never gets here.
        currentCoroutineContext().ensureActive()
        onClear?.invoke()
        clearError?.let { throw it }
        clearCount++
        session = null
        profile.value = null
        currentGeneration++
        state.value = SessionState.SignedOut
    }

    override suspend fun clear(ifGenerationIs: Int): Boolean {
        if (currentGeneration != ifGenerationIs) return false
        clear()
        return true
    }

    override suspend fun generation(): Int = currentGeneration

    override suspend fun states(): StateFlow<SessionState?> {
        if (state.value == null) {
            state.value = session?.let { SessionState.SignedIn(User(it.email)) } ?: SessionState.SignedOut
        }
        return state
    }

    override fun profileStates(): StateFlow<Profile?> = profile

    /** Like the real storage: a profile from a replaced or cleared session is dropped. */
    override suspend fun saveProfile(profile: Profile, ifGenerationIs: Int): Boolean {
        if (currentGeneration != ifGenerationIs) return false
        this.profile.value = profile
        return true
    }
}
