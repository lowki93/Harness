package com.harness.app.screens.environment

import com.harness.app.core.model.ApiEnvironment
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.EnvironmentRepositoryMock
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class EnvironmentPickerViewModelTests {

    class Shake {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        @Test
        fun givenPickerAvailable_whenShaken_thenSheetIsShownWithBothEnvironmentsAndActiveOneMarked() {
            val viewModel = EnvironmentPickerViewModel(EnvironmentRepositoryMock(ApiEnvironment.Staging))

            viewModel.onShake()

            val state = viewModel.state.value
            assertTrue(state.isVisible)
            assertEquals(listOf(ApiEnvironment.Dev, ApiEnvironment.Staging), state.items.map { it.environment })
            assertEquals(listOf(false, true), state.items.map { it.isActive })
        }

        @Test
        fun givenPickerUnavailable_whenShaken_thenNothingOpens() {
            val viewModel = EnvironmentPickerViewModel(EnvironmentRepositoryMock(isPickerAvailable = false))

            viewModel.onShake()

            assertFalse(viewModel.state.value.isVisible)
        }
    }

    class Select {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()

        private val repository = EnvironmentRepositoryMock(ApiEnvironment.Staging)

        @Test
        fun givenOtherEnvironment_whenSelecting_thenRepositorySelectsItAndSheetCloses() {
            val viewModel = EnvironmentPickerViewModel(repository)
            viewModel.onShake()

            viewModel.select(ApiEnvironment.Dev)

            assertEquals(listOf(ApiEnvironment.Dev), repository.selections)
            assertFalse(viewModel.state.value.isVisible)
        }

        @Test
        fun givenActiveEnvironment_whenSelecting_thenSheetCloses() {
            val viewModel = EnvironmentPickerViewModel(repository)
            viewModel.onShake()

            viewModel.select(ApiEnvironment.Staging)

            assertFalse(viewModel.state.value.isVisible)
        }
    }
}
