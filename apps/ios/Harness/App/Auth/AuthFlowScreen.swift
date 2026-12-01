import SwiftRouting
import SwiftUI

/// The signed-out flow: its own navigation hierarchy, shown while no session exists (D59).
struct AuthFlowScreen: View {
    var body: some View {
        RoutingView(destination: AuthRoute.self, root: .logIn)
    }
}
