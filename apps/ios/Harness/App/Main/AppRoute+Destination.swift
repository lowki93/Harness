import SwiftRouting
import SwiftUI

/// Route → SwiftUI screen. View models come from the global `appDependencies`; each screen takes only its view model (D47).
extension AppRoute: RouteDestination {
    static func view(for route: AppRoute) -> some View {
        AppRouteDestination(route: route)
    }
}

/// Reads the signed-in user from the flow, so Signed in shows it without reading storage again.
private struct AppRouteDestination: View {
    @Environment(\.signedInUser) private var user
    let route: AppRoute

    var body: some View {
        switch (route, user) {
        case (.home, let user?):
            SignedInScreen(viewModel: appDependencies.makeSignedInViewModel(user: user))
        case (.home, nil):
            // Unreachable: AppFlowScreen is only shown while signed in, with the user set.
            EmptyView()
        }
    }
}
