package com.harness.app.app.auth

import androidx.compose.runtime.Composable
import androidx.lifecycle.viewmodel.compose.viewModel
import com.harness.app.app.LocalAppDependencies
import com.harness.app.app.Router
import com.harness.app.app.RoutingHost
import com.harness.app.screens.checkemail.CheckEmailScreen
import com.harness.app.screens.forgotpassword.ForgotPasswordScreen
import com.harness.app.screens.login.LogInScreen
import com.harness.app.screens.resetpassword.ResetPasswordScreen
import com.harness.app.screens.secondfactor.SecondFactorScreen
import com.harness.app.screens.signup.SignUpScreen

/** The signed-out flow, with its own back stack, shown while no session exists (D59). Route → screen. */
@Composable
internal fun AuthFlow() {
    val dependencies = LocalAppDependencies.current
    val router = viewModel { Router(AuthRoute.LogIn) }
    RoutingHost(router) { route ->
        when (route) {
            AuthRoute.LogIn -> LogInScreen(viewModel { dependencies.makeLogInViewModel(router) })
            AuthRoute.SignUp -> SignUpScreen(viewModel { dependencies.makeSignUpViewModel(router) })
            AuthRoute.CheckEmail -> CheckEmailScreen(viewModel { dependencies.makeCheckEmailViewModel(router) })
            AuthRoute.ForgotPassword -> ForgotPasswordScreen(viewModel { dependencies.makeForgotPasswordViewModel(router) })
            AuthRoute.SecondFactor -> SecondFactorScreen(viewModel { dependencies.makeSecondFactorViewModel(router) })
            AuthRoute.ResetPassword -> ResetPasswordScreen(viewModel { dependencies.makeResetPasswordViewModel(router) })
        }
    }
}
