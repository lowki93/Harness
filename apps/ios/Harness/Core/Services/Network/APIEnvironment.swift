import Foundation

/// The API a build talks to: the developer's tunnel to the local API, or the shared staging (D5).
/// Debug builds pick one with the shake picker; release builds always use staging (D9).
enum APIEnvironment: String, CaseIterable, Sendable, Hashable {
    case dev
    case staging

    /// Paths are appended with `appending(path:)`, so staging keeps its `/api` prefix.
    var baseURL: URL {
        switch self {
        case .dev: URL(string: "https://equal-catering-tropics.ngrok-free.dev")!
        case .staging: URL(string: "https://harness-staging.kevinbudain.fr/api")!
        }
    }
}
