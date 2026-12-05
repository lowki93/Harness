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

    /**
     * Makes [environment] active and clears the stored session, which publishes signed out so the log-in screen shows:
     * a token of one environment is not valid on the other. The active environment, or any call in a release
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

    override suspend fun select(environment: ApiEnvironment) {
        if (!store.isSwitchable || environment == store.current.value) return
        store.select(environment)
        sessionStorage.clear()
    }
}
