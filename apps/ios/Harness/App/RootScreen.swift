import SwiftUI

/// Root of the app: switches between the two navigation flows on the session state (D59).
struct RootScreen: View {
    @State var viewModel: RootViewModel
    @Environment(\.scenePhase) private var scenePhase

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
        // Present from launch, so a link that starts the app is kept for the screens that read it later (D32).
        .onOpenURL { url in Task { await viewModel.open(url: url) } }
        // Restarts, so the stream is closed and reopened, when the user, the session state or the scene phase changes (D25).
        .task(id: ProfileStreamID(state: viewModel.state, isActive: scenePhase == .active)) {
            await viewModel.followProfile(isActive: scenePhase == .active)
        }
    }
}

private extension RootScreen {
    /// What the profile stream depends on: a change of any part restarts the task that holds it.
    struct ProfileStreamID: Equatable {
        let state: SessionState?
        let isActive: Bool
    }
}
