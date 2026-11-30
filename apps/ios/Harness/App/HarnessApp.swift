import SwiftUI

@main
struct HarnessApp: App {
    var body: some Scene {
        WindowGroup {
            RootScreen(viewModel: appDependencies.makeRootViewModel())
        }
    }
}
