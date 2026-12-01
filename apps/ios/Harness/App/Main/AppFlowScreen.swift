import SwiftRouting
import SwiftUI

/// The signed-in flow: its own navigation hierarchy, shown while a session exists (D59).
/// The user of the signed-in state goes down the environment, since routes carry no data.
struct AppFlowScreen: View {
    let user: User

    var body: some View {
        RoutingView(destination: AppRoute.self, root: .home)
            .environment(\.signedInUser, user)
    }
}

extension EnvironmentValues {
    /// The user of the signed-in state, set by `AppFlowScreen`; `nil` outside the signed-in flow.
    @Entry var signedInUser: User?
}
