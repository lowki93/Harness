package com.harness.app.screens.security

import androidx.lifecycle.ViewModel
import com.harness.app.app.Navigator
import com.harness.app.app.main.AppRoute

/** Sign-in & security: the entry to Change email, Change password, Devices and Delete account. */
internal class SecurityViewModel(private val navigator: Navigator<AppRoute>) : ViewModel() {

    fun changeEmail() = navigator.push(AppRoute.ChangeEmail)

    fun changePassword() = navigator.push(AppRoute.ChangePassword)

    fun devices() = navigator.push(AppRoute.Devices)

    fun deleteUser() = navigator.push(AppRoute.DeleteUser)

    fun back() = navigator.pop()
}
