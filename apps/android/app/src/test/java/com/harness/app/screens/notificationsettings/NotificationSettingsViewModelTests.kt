package com.harness.app.screens.notificationsettings

import com.harness.app.app.main.AppRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.ChannelSwitches
import com.harness.app.core.model.NotificationChannel
import com.harness.app.core.model.NotificationSettings
import com.harness.app.core.model.NotificationType
import com.harness.app.mock.app.NavigatorMock
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.NotificationRepositoryMock
import com.harness.app.mock.repository.NotificationRepositoryMock.Call
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

private val matrix = NotificationSettings(ChannelSwitches(email = true, push = false), ChannelSwitches(email = false, push = true))

@RunWith(Enclosed::class)
class NotificationSettingsViewModelTests {

    class Loading {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val navigator = NavigatorMock<AppRoute>()

        @Test
        fun givenTheCallInFlight_thenIsLoadingWithNoMatrix() = runTest {
            val repository = NotificationRepositoryMock(settings = matrix).apply { gate = CompletableDeferred() }

            val viewModel = NotificationSettingsViewModel(repository, navigator)

            assertTrue(viewModel.state.value.isLoading)
            assertNull(viewModel.state.value.settings)
            repository.gate!!.complete(Unit)
        }

        @Test
        fun givenAMatrix_whenCreated_thenShowsItAndStopsLoading() = runTest {
            val viewModel = NotificationSettingsViewModel(NotificationRepositoryMock(settings = matrix), navigator)

            assertEquals(matrix, viewModel.state.value.settings)
            assertFalse(viewModel.state.value.isLoading)
            assertNull(viewModel.state.value.error)
        }

        @Test
        fun givenAFailure_whenCreated_thenShowsTheErrorWithNoMatrix() = runTest {
            val repository = NotificationRepositoryMock(settingsError = AuthError.Transport)

            val viewModel = NotificationSettingsViewModel(repository, navigator)

            assertEquals(AuthError.Transport, viewModel.state.value.error)
            assertNull(viewModel.state.value.settings)
            assertFalse(viewModel.state.value.isLoading)
        }

        @Test
        fun givenTheSessionEnded_whenCreated_thenShowsNoBanner() = runTest {
            val viewModel = NotificationSettingsViewModel(NotificationRepositoryMock(settingsError = AuthError.SignedOut), navigator)

            assertNull(viewModel.state.value.error)
        }

        @Test
        fun givenBack_thenPops() = runTest {
            NotificationSettingsViewModel(NotificationRepositoryMock(settings = matrix), navigator).back()

            assertEquals(1, navigator.popCount)
        }
    }

    class Flipping {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val navigator = NavigatorMock<AppRoute>()

        @Test
        fun givenASwitchFlipped_thenSavesTheFullMatrixWithOnlyThatSwitchChanged() = runTest {
            val repository = NotificationRepositoryMock(settings = matrix)
            val viewModel = NotificationSettingsViewModel(repository, navigator)

            viewModel.set(NotificationType.NewSignIn, NotificationChannel.Push, enabled = true)

            val expected = NotificationSettings(ChannelSwitches(email = true, push = true), ChannelSwitches(email = false, push = true))
            assertEquals(listOf(Call.Settings, Call.UpdateSettings(expected)), repository.calls)
            assertEquals(expected, viewModel.state.value.settings)
            assertNull(viewModel.state.value.error)
            assertFalse(viewModel.state.value.isSaving)
        }

        @Test
        fun givenASaveInFlight_thenShowsTheNewValueAtOnceAndLocksTheSwitches() = runTest {
            val repository = NotificationRepositoryMock(settings = matrix)
            val viewModel = NotificationSettingsViewModel(repository, navigator)
            repository.gate = CompletableDeferred()

            viewModel.set(NotificationType.DeviceLoggedOut, NotificationChannel.Email, enabled = true)

            assertTrue(viewModel.state.value.isSaving)
            assertTrue(viewModel.state.value.settings!!.deviceLoggedOut.email)
            repository.gate!!.complete(Unit)
        }

        @Test
        fun givenASaveInFlight_whenFlippingAnother_thenIgnoresIt() = runTest {
            val repository = NotificationRepositoryMock(settings = matrix)
            val viewModel = NotificationSettingsViewModel(repository, navigator)
            repository.gate = CompletableDeferred()
            viewModel.set(NotificationType.NewSignIn, NotificationChannel.Push, enabled = true)

            viewModel.set(NotificationType.DeviceLoggedOut, NotificationChannel.Email, enabled = true)

            assertEquals(1, repository.calls.count { it is Call.UpdateSettings })
            repository.gate!!.complete(Unit)
        }

        @Test
        fun givenAFailure_thenRevertsTheSwitchAndShowsTheError() = runTest {
            val repository = NotificationRepositoryMock(settings = matrix)
            val viewModel = NotificationSettingsViewModel(repository, navigator)
            repository.updateError = AuthError.Transport

            viewModel.set(NotificationType.NewSignIn, NotificationChannel.Push, enabled = true)

            assertEquals(matrix, viewModel.state.value.settings)
            assertEquals(AuthError.Transport, viewModel.state.value.error)
            assertFalse(viewModel.state.value.isSaving)
        }

        @Test
        fun givenAFailureThenASuccess_thenClearsTheError() = runTest {
            val repository = NotificationRepositoryMock(settings = matrix)
            val viewModel = NotificationSettingsViewModel(repository, navigator)
            repository.updateError = AuthError.Transport
            viewModel.set(NotificationType.NewSignIn, NotificationChannel.Push, enabled = true)
            repository.updateError = null

            viewModel.set(NotificationType.NewSignIn, NotificationChannel.Push, enabled = true)

            assertNull(viewModel.state.value.error)
            assertTrue(viewModel.state.value.settings!!.newSignIn.push)
        }

        @Test
        fun givenTheSessionEnded_whenSaving_thenRevertsWithNoBanner() = runTest {
            val repository = NotificationRepositoryMock(settings = matrix)
            val viewModel = NotificationSettingsViewModel(repository, navigator)
            repository.updateError = AuthError.SessionExpired

            viewModel.set(NotificationType.NewSignIn, NotificationChannel.Push, enabled = true)

            assertEquals(matrix, viewModel.state.value.settings)
            assertNull(viewModel.state.value.error)
        }

        @Test
        fun givenNoMatrixLoaded_whenFlipping_thenDoesNothing() = runTest {
            val repository = NotificationRepositoryMock(settingsError = AuthError.Transport)
            val viewModel = NotificationSettingsViewModel(repository, navigator)

            viewModel.set(NotificationType.NewSignIn, NotificationChannel.Push, enabled = true)

            assertEquals(listOf<Call>(Call.Settings), repository.calls)
        }
    }
}
