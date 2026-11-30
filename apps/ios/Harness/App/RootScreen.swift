import SwiftRouting
import SwiftUI

/// Root of the navigation hierarchy: one `RoutingView` opened on the screen the stored session calls for.
struct RootScreen: View {
    @State var viewModel: RootViewModel

    var body: some View {
        Group {
            if let route = viewModel.initialRoute {
                RoutingView(destination: AppRoute.self, root: route)
            } else {
                ProgressView()
            }
        }
        .task { await viewModel.load() }
    }
}
