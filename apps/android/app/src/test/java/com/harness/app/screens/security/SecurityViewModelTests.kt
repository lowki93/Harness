package com.harness.app.screens.security

import com.harness.app.app.main.AppRoute
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.TwoFactorStatus
import com.harness.app.mock.app.NavigatorMock
import com.harness.app.mock.coroutines.MainDispatcherRule
import com.harness.app.mock.repository.PasskeyRepositoryMock
import kotlinx.coroutines.CompletableDeferred
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class SecurityViewModelTests {

    class Navigation {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val navigator = NavigatorMock<AppRoute>()
        private val viewModel = SecurityViewModel(PasskeyRepositoryMock(), navigator)

        @Test
        fun givenChangeEmail_thenPushesTheChangeEmailRoute() {
            viewModel.changeEmail()

            assertEquals(listOf(AppRoute.ChangeEmail), navigator.pushes)
        }

        @Test
        fun givenChangePassword_thenPushesTheChangePasswordRoute() {
            viewModel.changePassword()

            assertEquals(listOf(AppRoute.ChangePassword), navigator.pushes)
        }

        @Test
        fun givenDevices_thenPushesTheDevicesRoute() {
            viewModel.devices()

            assertEquals(listOf(AppRoute.Devices), navigator.pushes)
        }

        @Test
        fun givenDeleteUser_thenPushesTheDeleteUserRoute() {
            viewModel.deleteUser()

            assertEquals(listOf(AppRoute.DeleteUser), navigator.pushes)
        }

        @Test
        fun givenBack_thenPopsOneScreen() {
            viewModel.back()

            assertEquals(1, navigator.popCount)
            assertEquals(0, navigator.popToRootCount)
        }
    }

    class TwoFactor {
        @get:Rule
        val mainDispatcher = MainDispatcherRule()
        private val navigator = NavigatorMock<AppRoute>()

        @Test
        fun givenTheStatusInFlight_thenIsLoadingWithNoStatus() {
            val repository = PasskeyRepositoryMock().apply { gate = CompletableDeferred() }

            val viewModel = SecurityViewModel(repository, navigator)

            assertTrue(viewModel.state.value.isLoading)
            assertNull(viewModel.state.value.twoFactor)
            assertFalse(viewModel.state.value.loadFailed)
            repository.gate!!.complete(Unit)
        }

        @Test
        fun givenPasskeys_whenShown_thenTwoFactorIsOnWithTheirCount() {
            val repository = PasskeyRepositoryMock().apply { twoFactor = TwoFactorStatus(passkeyCount = 3) }

            val viewModel = SecurityViewModel(repository, navigator)

            assertEquals(TwoFactorStatus(passkeyCount = 3), viewModel.state.value.twoFactor)
            assertTrue(viewModel.state.value.twoFactor!!.isEnabled)
            assertFalse(viewModel.state.value.isLoading)
        }

        @Test
        fun givenNoPasskey_whenShown_thenTwoFactorIsOff() {
            val viewModel = SecurityViewModel(PasskeyRepositoryMock(), navigator)

            assertEquals(TwoFactorStatus(passkeyCount = 0), viewModel.state.value.twoFactor)
            assertFalse(viewModel.state.value.twoFactor!!.isEnabled)
        }

        @Test
        fun givenTheStatusCannotBeRead_thenSaysUnavailableAndTheRestStillWorks() {
            val repository = PasskeyRepositoryMock(actionError = AuthError.Transport)

            val viewModel = SecurityViewModel(repository, navigator)
            viewModel.changeEmail()

            assertTrue(viewModel.state.value.loadFailed)
            assertNull(viewModel.state.value.twoFactor)
            assertFalse(viewModel.state.value.isLoading)
            assertEquals(listOf(AppRoute.ChangeEmail), navigator.pushes)
        }
    }
}
