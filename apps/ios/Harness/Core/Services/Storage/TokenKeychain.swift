import KeychainAccess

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

private extension KeychainAccessTokenStore {
    var keychain: Keychain {
        Keychain(service: service)
            .accessibility(.afterFirstUnlockThisDeviceOnly)
            .synchronizable(false)
    }
}
