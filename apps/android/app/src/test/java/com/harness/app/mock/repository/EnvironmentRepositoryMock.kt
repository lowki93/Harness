package com.harness.app.mock.repository

import com.harness.app.core.model.ApiEnvironment
import com.harness.app.core.repository.EnvironmentRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** An active environment the test reads; every selection is recorded in [selections]. */
internal class EnvironmentRepositoryMock(
    initial: ApiEnvironment = ApiEnvironment.Staging,
    override val isPickerAvailable: Boolean = true,
) : EnvironmentRepository {
    private val mutableActive = MutableStateFlow(initial)
    override val active: StateFlow<ApiEnvironment> = mutableActive
    private val recordedSelections = mutableListOf<ApiEnvironment>()
    val selections: List<ApiEnvironment> get() = recordedSelections

    override suspend fun load() = Unit

    override suspend fun select(environment: ApiEnvironment) {
        recordedSelections += environment
        mutableActive.value = environment
    }
}
