import Foundation
import Security
import Testing
@testable import Harness

/// Unsigned builds (`CODE_SIGNING_ALLOWED=NO`) have no keychain entitlement and fail with -34018, so these tests run only when the host can use the Keychain.
private let keychainIsAvailable: Bool = {
    let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "harness.tests.probe",
        kSecValueData as String: Data("probe".utf8),
    ]
    let status = SecItemAdd(query as CFDictionary, nil)
    SecItemDelete(query as CFDictionary)
    return status == errSecSuccess
}()

@Suite(.enabled(if: keychainIsAvailable, "Keychain needs a signed test host"))
struct KeychainSessionStorageTests {
    let service = "harness.tests.\(UUID().uuidString)"
    let sut: KeychainSessionStorage
    let session = Session(token: "tok_abc123", email: "ada@example.com")

    init() {
        sut = KeychainSessionStorage(service: service, suiteName: "harness.tests.\(UUID().uuidString)")
    }

    @Test func givenNothingStored_whenLoad_thenNil() async {
        #expect(await sut.load() == nil)
    }

    @Test func givenSavedSession_whenLoad_thenReturnsIt() async throws {
        try await sut.save(session)

        #expect(await sut.load() == session)
        await sut.clear()
    }

    @Test func givenSavedTwice_whenLoad_thenReturnsLatest() async throws {
        try await sut.save(session)
        let latest = Session(token: "tok_new", email: "bob@example.com")
        try await sut.save(latest)

        #expect(await sut.load() == latest)
        await sut.clear()
    }

    @Test func givenSavedSession_whenClear_thenLoadIsNil() async throws {
        try await sut.save(session)

        await sut.clear()

        #expect(await sut.load() == nil)
    }

    @Test func givenSavedSession_whenInspectKeychainItem_thenAfterFirstUnlockThisDeviceOnly() async throws {
        try await sut.save(session)
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecReturnAttributes as String: true,
        ]
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        await sut.clear()

        #expect(status == errSecSuccess)
        let attributes = result as? [String: Any]
        #expect(attributes?[kSecAttrAccessible as String] as? String == kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly as String)
    }
}
