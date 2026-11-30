import Foundation
import Security

/// Persists the current session across launches.
protocol SessionStorage: Sendable {
    func load() async -> Session?
    func save(_ session: Session) async throws
    func clear() async
}

/// Token in the Keychain (`AfterFirstUnlockThisDeviceOnly`, D21), email beside it in `UserDefaults` (D16).
struct KeychainSessionStorage: SessionStorage {
    private static let emailKey = "session.email"
    private static let account = "session-token"

    private let service: String
    private let suiteName: String?

    /// `UserDefaults` is not `Sendable`, so the suite is kept by name and opened on use.
    init(service: String = "com.harness.session", suiteName: String? = nil) {
        self.service = service
        self.suiteName = suiteName
    }

    private var defaults: UserDefaults {
        suiteName.flatMap { UserDefaults(suiteName: $0) } ?? .standard
    }

    func load() async -> Session? {
        guard let token = readToken(), let email = defaults.string(forKey: Self.emailKey) else {
            // Half a session (token or email alone) reads as signed out and is removed.
            await clear()
            return nil
        }
        return Session(token: token, email: email)
    }

    func save(_ session: Session) async throws {
        deleteToken()
        var attributes = baseQuery
        attributes[kSecValueData as String] = Data(session.token.utf8)
        attributes[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let status = SecItemAdd(attributes as CFDictionary, nil)
        guard status == errSecSuccess else {
            throw KeychainError(status: status)
        }
        defaults.set(session.email, forKey: Self.emailKey)
    }

    func clear() async {
        deleteToken()
        defaults.removeObject(forKey: Self.emailKey)
    }

    private var baseQuery: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: Self.account,
        ]
    }

    private func readToken() -> String? {
        var query = baseQuery
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data else {
            return nil
        }
        return String(data: data, encoding: .utf8)
    }

    private func deleteToken() {
        SecItemDelete(baseQuery as CFDictionary)
    }
}

struct KeychainError: Error, Equatable {
    let status: OSStatus
}
