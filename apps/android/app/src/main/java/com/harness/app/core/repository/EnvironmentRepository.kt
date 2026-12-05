package com.harness.app.core.repository

import com.harness.app.core.model.ApiEnvironment
import com.harness.app.core.services.storage.EnvironmentStore
import com.harness.app.core.services.storage.SessionStorage
import kotlinx.coroutines.flow.StateFlow

/** The API environment of the app, switchable in debug builds only (D9). */
internal interface EnvironmentRepository {
    /** `false` in release builds: shaking opens nothing. */
    val isPickerAvailable: Boolean

    val active: StateFlow<ApiEnvironment>

    /** Reads the stored environment off the main thread; [active] is staging until it ran. */
    suspend fun load()

    /**
     * Clears the stored session, which publishes signed out so the log-in screen shows, then makes [environment]
     * active: a token of one environment is never sent to the other. A failed clear leaves the old environment. The active environment, or any call in a release
     * build, does nothing.
     */
    suspend fun select(environment: ApiEnvironment)
}

internal class DefaultEnvironmentRepository(
    private val store: EnvironmentStore,
    private val sessionStorage: SessionStorage,
) : EnvironmentRepository {

    override val isPickerAvailable: Boolean get() = store.isSwitchable

    override val active: StateFlow<ApiEnvironment> get() = store.current

    override suspend fun load() = store.load()

    override suspend fun select(environment: ApiEnvironment) {
        store.load()
        if (!store.isSwitchable || environment == store.current.value) return
        sessionStorage.clear()
        store.select(environment)
    }
}
