import SwiftRouting
import SwiftUI

/// Route → SwiftUI screen. View models come from the global `appDependencies`; each screen takes only its view model (D47).
extension AuthRoute: RouteDestination {
    static func view(for route: AuthRoute) -> some View {
        AuthRouteDestination(route: route)
    }
}

/// Reads the router of the stack the screen is shown in, which Log in needs to push Sign up, Sign up to pop back and Check your email to pop to Log in.
private struct AuthRouteDestination: View {
    @Environment(\.router) private var router
    let route: AuthRoute

    var body: some View {
        switch route {
        case .logIn:
            LogInScreen(viewModel: appDependencies.makeLogInViewModel(router: router))
        case .signUp:
            SignUpScreen(viewModel: appDependencies.makeSignUpViewModel(router: router))
        case .checkEmail:
            CheckEmailScreen(viewModel: appDependencies.makeCheckEmailViewModel(router: router))
        case .forgotPassword:
            ForgotPasswordScreen(viewModel: appDependencies.makeForgotPasswordViewModel(router: router))
        case .resetPassword:
            ResetPasswordScreen(viewModel: appDependencies.makeResetPasswordViewModel(router: router))
        case .secondFactor:
            SecondFactorScreen(viewModel: appDependencies.makeSecondFactorViewModel(router: router))
        }
    }
}
