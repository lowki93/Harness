import Foundation
import Observation

/// The active API environment, persisted in `UserDefaults` (D9).
/// Release builds ignore any stored choice and always use staging: the picker and the stored value exist in debug builds only.
/// Main-actor and observable, not an actor: the composition root reads it synchronously and the root view follows it.
@MainActor
@Observable
final class EnvironmentStore {
    private static let key = "api.environment"

    private(set) var current: APIEnvironment

    @ObservationIgnored private let defaults: UserDefaults

    init(defaults: UserDefaults) {
        self.defaults = defaults
        #if DEBUG
        current = defaults.string(forKey: Self.key).flatMap(APIEnvironment.init(rawValue:)) ?? .staging
        #else
        current = .staging
        #endif
    }

    /// Persists the choice. Does nothing in release builds.
    func select(_ environment: APIEnvironment) {
        #if DEBUG
        defaults.set(environment.rawValue, forKey: Self.key)
        current = environment
        #endif
    }
}
