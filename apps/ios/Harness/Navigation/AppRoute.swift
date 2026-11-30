import SwiftRouting
import SwiftUI

/// Every screen of the app. The root swaps between `logIn` and `signedIn`; `signUp` is pushed on Log in.
enum AppRoute: Route {
    /// `notice` is shown above the form, e.g. the expired-session message.
    case logIn(notice: String?)
    case signUp
    /// `verifySession` is true when the screen comes from a stored session that the server has not confirmed yet.
    case signedIn(email: String, verifySession: Bool)

    var name: String {
        switch self {
        case .logIn: "logIn"
        case .signUp: "signUp"
        case .signedIn: "signedIn"
        }
    }
}

extension AppRoute: RouteDestination {
    static func view(for route: AppRoute) -> some View {
        AppRouteDestination(route: route)
    }
}

/// Builds each screen with the repository from the environment and the router of its stack.
private struct AppRouteDestination: View {
    @Environment(\.router) private var router
    @Environment(\.authRepository) private var repository
    let route: AppRoute

    var body: some View {
        if let repository {
            switch route {
            case .logIn(let notice):
                LogInView(viewModel: LogInViewModel(repository: repository, router: router, notice: notice))
            case .signUp:
                SignUpView(viewModel: SignUpViewModel(repository: repository, router: router))
            case .signedIn(let email, let verifySession):
                SignedInView(viewModel: SignedInViewModel(
                    email: email,
                    verifiesSession: verifySession,
                    repository: repository,
                    router: router
                ))
            }
        }
    }
}

extension EnvironmentValues {
    /// Set once at the root so route destinations can build their view models.
    @Entry var authRepository: (any AuthRepository)?
}
