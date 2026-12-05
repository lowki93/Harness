import Foundation

/// Persists the active API environment across launches (D9).
protocol EnvironmentStorage: Sendable {
    /// The stored choice; staging when none is stored or the value is unknown.
    func load() async -> APIEnvironment
    func save(_ environment: APIEnvironment) async
}

/// The choice in `UserDefaults`; an actor owns the suite, so access is serialised (D49).
/// Release builds ignore any stored choice and always use staging: the picker and the stored value exist in debug builds only.
actor UserDefaultsEnvironmentStorage: EnvironmentStorage {
    private static let key = "api.environment"

    private let defaults: UserDefaults

    /// Always owns a named suite, never `.standard`.
    init(suiteName: String) {
        // `UserDefaults(suiteName:)` only returns nil for the app's own bundle id or the global domain.
        self.defaults = UserDefaults(suiteName: suiteName) ?? UserDefaults()
    }

    func load() async -> APIEnvironment {
        #if DEBUG
        defaults.string(forKey: Self.key).flatMap(APIEnvironment.init(rawValue:)) ?? .staging
        #else
        .staging
        #endif
    }

    /// Does nothing in release builds.
    func save(_ environment: APIEnvironment) async {
        #if DEBUG
        defaults.set(environment.rawValue, forKey: Self.key)
        #endif
    }
}
