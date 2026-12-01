import SwiftRouting
import SwiftUI

/// Route → SwiftUI screen. View models come from the global `appDependencies`; each screen takes only its view model (D47).
extension AppRoute: RouteDestination {
    static func view(for route: AppRoute) -> some View {
        switch route {
        case .home:
            SignedInScreen(viewModel: appDependencies.makeSignedInViewModel())
        }
    }
}
