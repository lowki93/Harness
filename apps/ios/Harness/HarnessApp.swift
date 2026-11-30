import SwiftUI

@main
struct HarnessApp: App {
    private let repository: any AuthRepository = AppDependencies().makeAuthRepository()

    var body: some Scene {
        WindowGroup {
            RootView(repository: repository)
        }
    }
}
