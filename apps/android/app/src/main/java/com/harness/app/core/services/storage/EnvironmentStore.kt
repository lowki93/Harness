package com.harness.app.core.services.storage

import com.harness.app.core.model.ApiEnvironment
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/**
 * The active [ApiEnvironment], persisted across launches: staging until a debug build picks another one (D9).
 * A release build ignores any stored choice and never writes one ([isDebug] false).
 *
 * The preferences are read on [dispatcher] by [load], never at construction, and a [Mutex] serialises [load] and
 * [select]. [current] is the in-memory value, so the API client reads it without I/O; it stays staging until [load]
 * ran, which the API configuration awaits before every request.
 */
internal class EnvironmentStore(
    private val store: KeyValueStore,
    private val isDebug: Boolean,
    private val dispatcher: CoroutineDispatcher,
) {
    private val mutex = Mutex()
    private var isLoaded = false
    private val state = MutableStateFlow(ApiEnvironment.Staging)

    val current: StateFlow<ApiEnvironment> = state.asStateFlow()

    /** Whether the active environment can change at all. */
    val isSwitchable: Boolean get() = isDebug

    /** Reads the stored choice once; later calls, and any call after a [select], do nothing. */
    suspend fun load() = mutex.withLock { loadLocked() }

    suspend fun select(environment: ApiEnvironment) {
        if (!isDebug) return
        mutex.withLock {
            withContext(dispatcher) { store.write(mapOf(KEY to environment.name.lowercase())) }
            state.value = environment
            isLoaded = true
        }
    }

    private suspend fun loadLocked() {
        if (isLoaded) return
        if (isDebug) {
            val stored = withContext(dispatcher) { store.string(KEY) }
            state.value = ApiEnvironment.entries.firstOrNull { it.name.lowercase() == stored } ?: ApiEnvironment.Staging
        }
        isLoaded = true
    }
}

private const val KEY = "environment"
