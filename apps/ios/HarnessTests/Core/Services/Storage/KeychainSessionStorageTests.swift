import Foundation
import Security
import Testing
@testable import Harness

/// Needs a Keychain entitlement: build with ad-hoc signing (`CODE_SIGN_IDENTITY=- CODE_SIGNING_REQUIRED=NO`, see testing.md §8).
/// An unsigned build fails these tests with -34018 instead of skipping them.
struct KeychainSessionStorageTests {
    let service = "harness.tests.\(UUID().uuidString)"
    let sut: KeychainSessionStorage
    let suiteName = "harness.tests.\(UUID().uuidString)"
    let session = Session(token: "tok_abc123", email: "ada@example.com")

    init() {
        sut = KeychainSessionStorage(service: service, suiteName: suiteName)
    }

    @Test func givenNothingStored_whenLoad_thenNil() async throws {
        #expect(try await sut.load() == nil)
    }

    @Test func givenSavedSession_whenStoredEmail_thenReturnsEmailWithoutTouchingKeychain() async throws {
        try await sut.save(session)

        #expect(await sut.storedEmail() == "ada@example.com")
        await sut.clear()
    }

    @Test func givenSavedSession_whenToken_thenReturnsTokenAndNilOnceCleared() async throws {
        try await sut.save(session)

        #expect(try await sut.token() == "tok_abc123")

        await sut.clear()
        #expect(try await sut.token() == nil)
    }

    @Test func givenKeychainReadError_whenToken_thenThrows() async {
        let keychain = TokenKeychainFake(token: "tok_abc123", readError: SessionStorageMockError.unreadable)
        let sut = KeychainSessionStorage(keychain: keychain, suiteName: suiteName)

        await #expect(throws: SessionStorageMockError.unreadable) { _ = try await sut.token() }
    }

    /// The token left behind reads as half a session: it is never handed to the API client (access 26.2).
    @Test func givenKeychainRemovalFails_whenClear_thenTokenIsNil() async throws {
        let keychain = TokenKeychainFake(removeError: SessionStorageMockError.unreadable)
        let sut = KeychainSessionStorage(keychain: keychain, suiteName: suiteName)
        try await sut.save(session)

        await sut.clear()

        #expect(try keychain.token() == "tok_abc123")
        #expect(try await sut.token() == nil)
    }

    @Test(.timeLimit(.minutes(1))) func givenKeychainRemovalFails_whenClear_thenStatesAreSignedOut() async throws {
        let keychain = TokenKeychainFake(removeError: SessionStorageMockError.unreadable)
        let sut = KeychainSessionStorage(keychain: keychain, suiteName: suiteName)
        try await sut.save(session)

        await sut.clear()

        var states = await sut.states().makeAsyncIterator()
        #expect(await states.next() == .signedOut)
    }

    @Test func givenNothingStored_whenStoredEmail_thenNil() async {
        #expect(await sut.storedEmail() == nil)
    }

    @Test func givenSavedSession_whenLoad_thenReturnsIt() async throws {
        try await sut.save(session)

        #expect(try await sut.load() == session)
        await sut.clear()
    }

    @Test func givenSavedTwice_whenLoad_thenReturnsLatest() async throws {
        try await sut.save(session)
        let latest = Session(token: "tok_new", email: "bob@example.com")
        try await sut.save(latest)

        #expect(try await sut.load() == latest)
        await sut.clear()
    }

    @Test func givenSavedSession_whenClear_thenLoadIsNil() async throws {
        try await sut.save(session)

        await sut.clear()

        #expect(try await sut.load() == nil)
    }

    @Test func givenTokenWithoutEmail_whenLoad_thenNilAndTokenIsCleared() async throws {
        try await sut.save(session)
        UserDefaults(suiteName: suiteName)?.removeObject(forKey: "session.email")

        #expect(try await sut.load() == nil)
        #expect(!keychainHasItem)
    }

    @Test func givenEmailWithoutToken_whenLoad_thenNilAndEmailIsCleared() async throws {
        UserDefaults(suiteName: suiteName)?.set("ada@example.com", forKey: "session.email")

        #expect(try await sut.load() == nil)
        #expect(storedEmail == nil)
    }

    @Test func givenKeychainReadError_whenLoad_thenThrowsAndKeepsTokenAndEmail() async throws {
        let defaults = try #require(UserDefaults(suiteName: suiteName))
        defaults.set("ada@example.com", forKey: "session.email")
        let keychain = TokenKeychainFake(token: "tok_abc123", readError: SessionStorageMockError.unreadable)
        let sut = KeychainSessionStorage(keychain: keychain, suiteName: suiteName)

        await #expect(throws: SessionStorageMockError.unreadable) { _ = try await sut.load() }
        #expect(keychain.removeCount == 0)
        #expect(storedEmail == "ada@example.com")
    }

    @Test func givenFreshStorage_whenSaveAndClear_thenGenerationIncreasesEachTime() async throws {
        let sut = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: suiteName)
        let start = await sut.generation()

        try await sut.save(session)
        let afterSave = await sut.generation()
        await sut.clear()
        let afterClear = await sut.generation()

        #expect(afterSave > start)
        #expect(afterClear > afterSave)
    }

    @Test func givenSavedSession_whenUpdateEmail_thenKeepsGenerationAndTokenAndStoresEmail() async throws {
        let sut = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: suiteName)
        try await sut.save(session)
        let generation = await sut.generation()

        let didUpdate = try await sut.updateEmail("new@example.com", ifGenerationIs: generation)

        #expect(didUpdate)
        #expect(await sut.generation() == generation)
        #expect(try await sut.load() == Session(token: "tok_abc123", email: "new@example.com"))
    }

    @Test func givenSaveSinceGeneration_whenUpdateEmail_thenChangesNothing() async throws {
        let sut = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: suiteName)
        try await sut.save(session)
        let stale = await sut.generation()
        try await sut.save(session)

        let didUpdate = try await sut.updateEmail("new@example.com", ifGenerationIs: stale)

        #expect(didUpdate == false)
        #expect(await sut.storedEmail() == "ada@example.com")
    }

    @Test(.timeLimit(.minutes(1))) func givenSubscriber_whenUpdateEmail_thenYieldsSignedInWithNewEmail() async throws {
        let sut = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: suiteName)
        try await sut.save(session)
        var states = await sut.states().makeAsyncIterator()
        _ = await states.next()

        _ = try await sut.updateEmail("new@example.com", ifGenerationIs: await sut.generation())

        #expect(await states.next() == .signedIn(User(email: "new@example.com")))
    }

    @Test func givenUnchangedGeneration_whenClearIfGenerationIs_thenClears() async throws {
        let sut = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: suiteName)
        try await sut.save(session)

        let didClear = await sut.clear(ifGenerationIs: await sut.generation())

        #expect(didClear)
        #expect(try await sut.load() == nil)
    }

    @Test func givenSaveSinceGeneration_whenClearIfGenerationIs_thenKeepsTheSession() async throws {
        let sut = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: suiteName)
        try await sut.save(session)
        let stale = await sut.generation()
        let latest = Session(token: "tok_new", email: "bob@example.com")
        try await sut.save(latest)

        let didClear = await sut.clear(ifGenerationIs: stale)

        #expect(!didClear)
        #expect(try await sut.load() == latest)
    }

    @Test func givenClearSinceGeneration_whenSaveIfGenerationIs_thenSavesNothing() async throws {
        let sut = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: suiteName)
        let stale = await sut.generation()
        await sut.clear()

        let didSave = try await sut.save(session, ifGenerationIs: stale)

        #expect(!didSave)
        #expect(try await sut.load() == nil)
    }

    @Test func givenUnchangedGeneration_whenSaveIfGenerationIs_thenSaves() async throws {
        let sut = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: suiteName)

        let didSave = try await sut.save(session, ifGenerationIs: await sut.generation())

        #expect(didSave)
        #expect(try await sut.load() == session)
    }

    @Test(.timeLimit(.minutes(1))) func givenNothingStored_whenStates_thenYieldsSignedOutFirst() async {
        var states = await sut.states().makeAsyncIterator()

        #expect(await states.next() == .signedOut)
    }

    @Test(.timeLimit(.minutes(1))) func givenSavedSession_whenStates_thenYieldsSignedInFirst() async throws {
        try await sut.save(session)
        var states = await sut.states().makeAsyncIterator()

        #expect(await states.next() == .signedIn(User(email: "ada@example.com")))
        await sut.clear()
    }

    @Test(.timeLimit(.minutes(1))) func givenKeychainReadErrorAndStoredEmail_whenStates_thenYieldsSignedInFromTheEmail() async throws {
        let defaults = try #require(UserDefaults(suiteName: suiteName))
        defaults.set("ada@example.com", forKey: "session.email")
        let keychain = TokenKeychainFake(token: "tok_abc123", readError: SessionStorageMockError.unreadable)
        let sut = KeychainSessionStorage(keychain: keychain, suiteName: suiteName)
        var states = await sut.states().makeAsyncIterator()

        #expect(await states.next() == .signedIn(User(email: "ada@example.com")))
    }

    @Test(.timeLimit(.minutes(1))) func givenKeychainReadErrorAndNoStoredEmail_whenStates_thenYieldsSignedOutAndKeepsTheToken() async {
        let keychain = TokenKeychainFake(token: "tok_abc123", readError: SessionStorageMockError.unreadable)
        let sut = KeychainSessionStorage(keychain: keychain, suiteName: suiteName)
        var states = await sut.states().makeAsyncIterator()

        #expect(await states.next() == .signedOut)
        #expect(keychain.removeCount == 0)
    }

    @Test(.timeLimit(.minutes(1))) func givenSubscriber_whenSaveThenClear_thenYieldsSignedInThenSignedOut() async throws {
        var states = await sut.states().makeAsyncIterator()
        #expect(await states.next() == .signedOut)

        try await sut.save(session)
        #expect(await states.next() == .signedIn(User(email: "ada@example.com")))

        await sut.clear()
        #expect(await states.next() == .signedOut)
    }

    @Test(.timeLimit(.minutes(1))) func givenTwoSubscribers_whenSave_thenBothReceiveIt() async throws {
        var first = await sut.states().makeAsyncIterator()
        var second = await sut.states().makeAsyncIterator()
        _ = await first.next()
        _ = await second.next()

        try await sut.save(session)

        #expect(await first.next() == .signedIn(User(email: "ada@example.com")))
        #expect(await second.next() == .signedIn(User(email: "ada@example.com")))
        await sut.clear()
    }

    @Test(.timeLimit(.minutes(1))) func givenSignedOut_whenClear_thenPublishesNothing() async throws {
        var states = await sut.states().makeAsyncIterator()
        #expect(await states.next() == .signedOut)

        await sut.clear()
        try await sut.save(session)

        #expect(await states.next() == .signedIn(User(email: "ada@example.com")))
        await sut.clear()
    }

    @Test(.timeLimit(.minutes(1))) func givenEndedSubscriber_whenSave_thenItIsRemovedAndOthersStillReceive() async throws {
        do { _ = await sut.states() }
        var other = await sut.states().makeAsyncIterator()
        _ = await other.next()

        try await sut.save(session)

        #expect(await other.next() == .signedIn(User(email: "ada@example.com")))
        #expect(await sut.subscriberCount == 1)
        await sut.clear()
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

    // MARK: - Profile (D22)

    @Test func givenNoProfile_whenProfile_thenNil() async {
        let sut = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: suiteName)

        #expect(await sut.profile() == nil)
    }

    @Test func givenSavedProfile_whenProfile_thenReturnsItFromMemoryOnly() async throws {
        let sut = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: suiteName)
        let generation = await sut.generation()

        #expect(await sut.saveProfile(.fixture(), ifGenerationIs: generation))

        #expect(await sut.profile() == .fixture())
        let relaunched = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: suiteName)
        #expect(await relaunched.profile() == nil)
    }

    @Test func givenSavedProfile_whenClear_thenProfileIsNil() async throws {
        let sut = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: suiteName)
        try await sut.save(session)
        _ = await sut.saveProfile(.fixture(), ifGenerationIs: await sut.generation())

        await sut.clear()

        #expect(await sut.profile() == nil)
    }

    @Test func givenSessionChangedMeanwhile_whenSaveProfile_thenItIsNotStored() async throws {
        let sut = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: suiteName)
        let generation = await sut.generation()
        await sut.clear()

        #expect(await sut.saveProfile(.fixture(), ifGenerationIs: generation) == false)

        #expect(await sut.profile() == nil)
    }

    @Test(.timeLimit(.minutes(1))) func givenSubscriber_whenProfileSavedThenCleared_thenStatesAreCurrentValueThenChanges() async throws {
        let sut = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: suiteName)
        try await sut.save(session)
        var states = await sut.profileStates().makeAsyncIterator()

        #expect(await states.next() == .some(nil))
        _ = await sut.saveProfile(.fixture(), ifGenerationIs: await sut.generation())
        #expect(await states.next() == .fixture())
        await sut.clear()
        #expect(await states.next() == .some(nil))
    }

    @Test(.timeLimit(.minutes(1))) func givenSavedProfile_whenSubscribe_thenFirstStateIsTheProfile() async throws {
        let sut = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: suiteName)
        _ = await sut.saveProfile(.fixture(), ifGenerationIs: await sut.generation())

        var states = await sut.profileStates().makeAsyncIterator()

        #expect(await states.next() == .fixture())
    }

    @Test(.timeLimit(.minutes(1))) func givenSameProfileSavedTwice_whenSubscribed_thenPublishedOnce() async throws {
        let sut = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: suiteName)
        var states = await sut.profileStates().makeAsyncIterator()
        _ = await states.next()
        let generation = await sut.generation()

        _ = await sut.saveProfile(.fixture(), ifGenerationIs: generation)
        _ = await sut.saveProfile(.fixture(), ifGenerationIs: generation)
        _ = await sut.saveProfile(.fixture(username: "grace"), ifGenerationIs: generation)

        #expect(await states.next() == .fixture())
        #expect(await states.next() == .fixture(username: "grace"))
    }
}

private extension KeychainSessionStorageTests {
    var storedEmail: String? {
        UserDefaults(suiteName: suiteName)?.string(forKey: "session.email")
    }

    var keychainHasItem: Bool {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
        ]
        return SecItemCopyMatching(query as CFDictionary, nil) == errSecSuccess
    }
}
