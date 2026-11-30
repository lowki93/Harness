import SwiftRouting
import SwiftUI

/// Root of the navigation hierarchy: one `RoutingView` opened on the screen the stored session calls for.
struct RootView: View {
    let repository: any AuthRepository
    @State private var viewModel: RootViewModel

    init(repository: any AuthRepository) {
        self.repository = repository
        _viewModel = State(initialValue: RootViewModel(repository: repository))
    }

    var body: some View {
        Group {
            if let route = viewModel.initialRoute {
                RoutingView(destination: AppRoute.self, root: route)
            } else {
                ProgressView()
            }
        }
        .environment(\.authRepository, repository)
        .task { await viewModel.load() }
    }
}
