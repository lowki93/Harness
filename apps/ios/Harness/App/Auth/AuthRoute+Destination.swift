import SwiftRouting
import SwiftUI

/// Route → SwiftUI screen. View models come from the global `appDependencies`; each screen takes only its view model (D47).
extension AuthRoute: RouteDestination {
    static func view(for route: AuthRoute) -> some View {
        AuthRouteDestination(route: route)
    }
}

/// Reads the router of the stack the screen is shown in, which Log in needs to push Sign up and Sign up to pop back.
private struct AuthRouteDestination: View {
    @Environment(\.router) private var router
    let route: AuthRoute

    var body: some View {
        switch route {
        case .logIn:
            LogInScreen(viewModel: appDependencies.makeLogInViewModel(router: router))
        case .signUp:
            SignUpScreen(viewModel: appDependencies.makeSignUpViewModel(router: router))
        }
    }
}
