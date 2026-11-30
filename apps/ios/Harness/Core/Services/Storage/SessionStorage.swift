import Foundation

/// Persists the current session across launches.
protocol SessionStorage: Sendable {
    /// `nil` when nothing (or only half a session) is stored; throws when the store cannot be read, without touching it.
    func load() async throws -> Session?
    /// The email kept beside the token, readable even when the Keychain is not; `nil` when none.
    func storedEmail() async -> String?
    func save(_ session: Session) async throws
    func clear() async
}

/// Token in the Keychain, email beside it in `UserDefaults` (D16, D44).
/// An actor owns the Keychain handle and the defaults suite, so access is serialised (D49).
/// It is also the `TokenProvider` the API client reads the Bearer token from (D48).
actor KeychainSessionStorage: SessionStorage, TokenProvider {
    private static let emailKey = "session.email"

    private let keychain: any TokenKeychain
    private let defaults: UserDefaults

    init(keychain: any TokenKeychain, suiteName: String? = nil) {
        self.keychain = keychain
        self.defaults = suiteName.flatMap { UserDefaults(suiteName: $0) } ?? .standard
    }

    init(service: String = "com.harness.session", suiteName: String? = nil) {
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
        try keychain.setToken(session.token)
        defaults.set(session.email, forKey: Self.emailKey)
    }

    func clear() async {
        try? keychain.removeToken()
        defaults.removeObject(forKey: Self.emailKey)
    }
}
