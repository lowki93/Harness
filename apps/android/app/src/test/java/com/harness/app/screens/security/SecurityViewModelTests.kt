package com.harness.app.screens.security

import com.harness.app.app.main.AppRoute
import com.harness.app.mock.app.NavigatorMock
import org.junit.Assert.assertEquals
import org.junit.Test

class SecurityViewModelTests {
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
    fun givenBack_thenPopsOneScreen() {
        viewModel.back()

        assertEquals(1, navigator.popCount)
        assertEquals(0, navigator.popToRootCount)
    }
}
