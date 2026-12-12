package com.harness.app.screens.security

import com.harness.app.app.main.AppRoute
import com.harness.app.mock.app.NavigatorMock
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class SecurityViewModelTests {

    class Navigation {
        private val navigator = NavigatorMock<AppRoute>()
        private val viewModel = SecurityViewModel(navigator)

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
}
