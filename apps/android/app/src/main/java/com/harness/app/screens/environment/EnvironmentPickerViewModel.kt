package com.harness.app.screens.environment

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.harness.app.core.model.ApiEnvironment
import com.harness.app.core.repository.EnvironmentRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

internal data class EnvironmentPickerState(val isVisible: Boolean = false, val items: List<Item> = emptyList()) {
    data class Item(val environment: ApiEnvironment, val isActive: Boolean)
}

/** Owned by the activity, not by the sheet, so a pick finishes after the sheet has left the screen. */
internal class EnvironmentPickerViewModel(private val repository: EnvironmentRepository) : ViewModel() {

    private val mutableState = MutableStateFlow(EnvironmentPickerState())
    val state: StateFlow<EnvironmentPickerState> = mutableState.asStateFlow()

    /** Opens the sheet in debug builds; a release build ignores it (AC16). */
    fun onShake() {
        if (!repository.isPickerAvailable || mutableState.value.isVisible) return
        viewModelScope.launch {
            repository.load()
            val active = repository.active.value
            mutableState.value = EnvironmentPickerState(
                isVisible = true,
                items = ApiEnvironment.entries.map { EnvironmentPickerState.Item(it, isActive = it == active) },
            )
        }
    }

    fun dismiss() {
        mutableState.value = mutableState.value.copy(isVisible = false)
    }

    fun select(environment: ApiEnvironment) {
        dismiss()
        viewModelScope.launch { repository.select(environment) }
    }
}
