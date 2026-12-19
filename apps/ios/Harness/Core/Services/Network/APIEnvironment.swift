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

    /// The web app's origin, where the passkey page of the second factor lives (D26).
    /// Staging serves the web at the root and the API under `/api`; the dev tunnel serves both from one origin.
    var webURL: URL {
        switch self {
        case .dev: baseURL
        case .staging: URL(string: "https://harness-staging.kevinbudain.fr")!
        }
    }
}
