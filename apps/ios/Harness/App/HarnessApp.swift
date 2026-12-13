import SwiftUI

@main
struct HarnessApp: App {
    init() {
        AppFlowScreen.styleBadge()
    }

    var body: some Scene {
        WindowGroup {
            Group {
                if let environment = appDependencies.activeEnvironment.current {
                    // A new environment gives the root a new identity, so every screen and view model is rebuilt on the new API.
                    RootScreen(viewModel: appDependencies.makeRootViewModel())
                        .id(environment)
                } else {
                    StartupView()
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .background(Color.background)
                }
            }
            .task { await appDependencies.observeEnvironment() }
            // On the group that exists from the first frame, so a link that starts the app is never dropped (D32).
            .onOpenURL { url in Task { await appDependencies.open(url: url) } }
            .environmentPicker()
        }
    }
}
