import Foundation

/// Persists the current session across launches.
protocol SessionStorage: Sendable {
    /// `nil` when nothing (or only half a session) is stored; throws when the store cannot be read, without touching it.
    func load() async throws -> Session?
    /// The email kept beside the token, readable even when the Keychain is not; `nil` when none.
    func storedEmail() async -> String?
    func save(_ session: Session) async throws
    func clear() async
    /// Bumped on every save and clear, so a caller can tell its session was replaced or removed meanwhile (D16, D57).
    func generation() async -> Int
    /// Clears only when no save or clear happened since `generation` was read; returns whether it cleared.
    func clear(ifGenerationIs generation: Int) async -> Bool
}

/// Token in the Keychain, email beside it in `UserDefaults` (D16, D44).
/// An actor owns the Keychain handle and the defaults suite, so access is serialised (D49).
/// It is also the `TokenProvider` the API client reads the Bearer token from (D48).
actor KeychainSessionStorage: SessionStorage, TokenProvider {
    private static let emailKey = "session.email"

    private let keychain: any TokenKeychain
    private let defaults: UserDefaults
    private var currentGeneration = 0

    /// Always owns a named suite, so the email never lands in `UserDefaults.standard`.
    init(keychain: any TokenKeychain, suiteName: String) {
        self.keychain = keychain
        // `UserDefaults(suiteName:)` only returns nil for the app's own bundle id or the global domain.
        self.defaults = UserDefaults(suiteName: suiteName) ?? UserDefaults()
    }

    init(service: String, suiteName: String) {
        self.init(keychain: KeychainAccessTokenStore(service: service), suiteName: suiteName)
    }

    func load() async throws -> Session? {
        // A read error propagates untouched: only a missing item is signed out.
        let token = try keychain.token()
        guard let token, let email = defaults.string(forKey: Self.emailKey) else {
            // Half a session (token or email alone) reads as signed out and is removed.
            await clear()
            return nil
        }
        return Session(token: token, email: email)
    }

    func token() async throws -> String? {
        try keychain.token()
    }

    func storedEmail() async -> String? {
        defaults.string(forKey: Self.emailKey)
    }

    func save(_ session: Session) async throws {
        currentGeneration += 1
        try keychain.setToken(session.token)
        defaults.set(session.email, forKey: Self.emailKey)
    }

    func clear() async {
        currentGeneration += 1
        try? keychain.removeToken()
        defaults.removeObject(forKey: Self.emailKey)
    }

    func generation() async -> Int {
        currentGeneration
    }

    func clear(ifGenerationIs generation: Int) async -> Bool {
        guard currentGeneration == generation else { return false }
        await clear()
        return true
    }
}
