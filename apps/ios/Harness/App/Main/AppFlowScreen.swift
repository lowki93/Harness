import SwiftRouting
import SwiftUI

/// The signed-in flow: its own navigation hierarchy, shown while a session exists (D59).
struct AppFlowScreen: View {
    var body: some View {
        RoutingView(destination: AppRoute.self, root: .home)
    }
}
