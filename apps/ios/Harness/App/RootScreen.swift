import SwiftUI

/// Root of the app: switches between the two navigation flows on the session state (D59).
struct RootScreen: View {
    @State var viewModel: RootViewModel

    var body: some View {
        Group {
            switch viewModel.state {
            case nil:
                StartupView()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(Color.background)
            case .signedOut:
                AuthFlowScreen()
            case .signedIn(let user):
                AppFlowScreen(user: user)
            }
        }
        .task { await viewModel.observe() }
    }
}
