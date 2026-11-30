import SwiftRouting
import SwiftUI

/// Route → SwiftUI screen. View models come from the global `appDependencies`; each screen takes only its view model (D47).
extension AppRoute: RouteDestination {
    static func view(for route: AppRoute) -> some View {
        AppRouteDestination(route: route)
    }
}

/// Reads the router of the stack the screen is shown in, which its view model needs to navigate.
private struct AppRouteDestination: View {
    @Environment(\.router) private var router
    let route: AppRoute

    var body: some View {
        switch route {
        case .logIn(let notice):
            LogInScreen(viewModel: appDependencies.makeLogInViewModel(notice: notice, router: router))
        case .signUp:
            SignUpScreen(viewModel: appDependencies.makeSignUpViewModel(router: router))
        case .signedIn(let email, let verifySession):
            SignedInScreen(viewModel: appDependencies.makeSignedInViewModel(
                email: email,
                verifiesSession: verifySession,
                router: router
            ))
        }
    }
}
