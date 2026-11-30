import Foundation

struct APIConfiguration: Sendable, Equatable {
    let baseURL: URL

    /// Base URL of the current build configuration.
    static var current: APIConfiguration {
        // shortcut: no production API is deployed yet, so every build uses the dev tunnel to the local API (D45).
        APIConfiguration(baseURL: URL(string: "https://equal-catering-tropics.ngrok-free.dev")!)
    }
}
