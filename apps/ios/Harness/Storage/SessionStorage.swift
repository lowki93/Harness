import Foundation
import KeychainAccess

/// Persists the current session across launches.
protocol SessionStorage: Sendable {
    /// `nil` when nothing (or only half a session) is stored; throws when the store cannot be read, without touching it.
    func load() async throws -> Session?
    /// The email kept beside the token, readable even when the Keychain is not; `nil` when none.
    func storedEmail() async -> String?
    func save(_ session: Session) async throws
    func clear() async
}

/// Seam over the Keychain, so a read error can be simulated in tests.
protocol TokenKeychain: Sendable {
    /// `nil` when no item exists; throws on any other failure.
    func token() throws -> String?
    func setToken(_ token: String) throws
    func removeToken() throws
}

/// KeychainAccess-backed token store (`AfterFirstUnlockThisDeviceOnly`, no iCloud sync, D44).
struct KeychainAccessTokenStore: TokenKeychain {
    private static let account = "session-token"

    private let service: String

    /// `Keychain` is not `Sendable`, so only the service name is kept and the handle is built on use.
    init(service: String) {
        self.service = service
    }

    private var keychain: Keychain {
        Keychain(service: service)
            .accessibility(.afterFirstUnlockThisDeviceOnly)
            .synchronizable(false)
    }

    func token() throws -> String? {
        try keychain.get(Self.account)
    }

    func setToken(_ token: String) throws {
        try keychain.set(token, key: Self.account)
    }

    func removeToken() throws {
        try keychain.remove(Self.account)
    }
}

/// Token in the Keychain, email beside it in `UserDefaults` (D16, D44).
struct KeychainSessionStorage: SessionStorage {
    private static let emailKey = "session.email"

    private let keychain: any TokenKeychain
    private let suiteName: String?

    /// `UserDefaults` is not `Sendable`, so the suite is kept by name and opened on use.
    init(keychain: any TokenKeychain, suiteName: String? = nil) {
        self.keychain = keychain
        self.suiteName = suiteName
    }

    init(service: String = "com.harness.session", suiteName: String? = nil) {
        self.init(keychain: KeychainAccessTokenStore(service: service), suiteName: suiteName)
    }

    private var defaults: UserDefaults {
        suiteName.flatMap { UserDefaults(suiteName: $0) } ?? .standard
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
