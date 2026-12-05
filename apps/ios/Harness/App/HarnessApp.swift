import SwiftUI

@main
struct HarnessApp: App {
    var body: some Scene {
        WindowGroup {
            // A new environment gives the root a new identity, so every screen and view model is rebuilt on the new API.
            RootScreen(viewModel: appDependencies.makeRootViewModel())
                .id(appDependencies.environmentStore.current)
                .environmentPicker()
        }
    }
}
