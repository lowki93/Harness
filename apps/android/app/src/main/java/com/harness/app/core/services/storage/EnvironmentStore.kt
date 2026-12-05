package com.harness.app.core.services.storage

import com.harness.app.core.model.ApiEnvironment
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext

/**
 * The active [ApiEnvironment], persisted across launches: staging until a debug build picks another one (D9).
 * A release build ignores any stored choice and never writes one ([isDebug] false).
 */
internal class EnvironmentStore(
    private val store: KeyValueStore,
    private val isDebug: Boolean,
    private val dispatcher: CoroutineDispatcher,
) {
    private val state = MutableStateFlow(if (isDebug) stored() else ApiEnvironment.Staging)

    val current: StateFlow<ApiEnvironment> = state.asStateFlow()

    /** Whether the active environment can change at all. */
    val isSwitchable: Boolean get() = isDebug

    suspend fun select(environment: ApiEnvironment) {
        if (!isDebug) return
        withContext(dispatcher) { store.write(mapOf(KEY to environment.name.lowercase())) }
        state.value = environment
    }

    private fun stored(): ApiEnvironment =
        ApiEnvironment.entries.firstOrNull { it.name.lowercase() == store.string(KEY) } ?: ApiEnvironment.Staging
}

private const val KEY = "environment"
