import Foundation

/// Persists the current session across launches.
protocol SessionStorage: Sendable {
    /// `nil` when nothing (or only half a session) is stored; throws when the store cannot be read, without touching it.
    func load() async throws -> Session?
    func save(_ session: Session) async throws
    /// Saves only when no save or clear happened since `generation` was read; returns whether it saved.
    func save(_ session: Session, ifGenerationIs generation: Int) async throws -> Bool
    /// Writes only the email beside the token and publishes it, without bumping the generation: the session is the same,
    /// so a profile stream tied to it keeps writing (D22, D30). Only when no save or clear happened since `generation` was read.
    func updateEmail(_ email: String, ifGenerationIs generation: Int) async throws -> Bool
    func clear() async
    /// Bumped on every save and clear (not on `updateEmail`), so a caller can tell its session was replaced or removed meanwhile (D16, D57).
    func generation() async -> Int
    /// Clears only when no save or clear happened since `generation` was read; returns whether it cleared.
    func clear(ifGenerationIs generation: Int) async -> Bool
    /// The current state first, then every change (save, clear); each call is its own subscription (D59).
    /// A Keychain read error falls back to the stored email, so it never signs the user out (D44).
    func states() async -> AsyncStream<SessionState>

    /// The profile held for this session, in memory only: never persisted, gone with `clear()` (D22).
    func profile() async -> Profile?
    /// Holds `profile` only when no save or clear happened since `generation` was read, so a late answer never
    /// lands after the session it belongs to; returns whether it stored it.
    func saveProfile(_ profile: Profile, ifGenerationIs generation: Int) async -> Bool
    /// The profile first (`nil` when none), then every change; each call is its own subscription.
    func profileStates() async -> AsyncStream<Profile?>
}

/// Token in the Keychain, email beside it in `UserDefaults` (D16, D44).
/// An actor owns the Keychain handle and the defaults suite, so access is serialised (D49).
/// It is also the `TokenProvider` the API client reads the Bearer token from (D48).
actor KeychainSessionStorage: SessionStorage, TokenProvider {
    private static let emailKey = "session.email"

    private let keychain: any TokenKeychain
    private let defaults: UserDefaults
    private var currentGeneration = 0
    private var subscribers: [UUID: AsyncStream<SessionState>.Continuation] = [:]
    /// What subscribers last saw, so a clear that changes nothing (half a session found on load) is not published.
    private var lastPublished: SessionState?
    /// In memory only (D22): a profile never outlives its session and adds no personal data at rest.
    private var currentProfile: Profile?
    private var profileSubscribers: [UUID: AsyncStream<Profile?>.Continuation] = [:]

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

    deinit {
        for continuation in subscribers.values { continuation.finish() }
        for continuation in profileSubscribers.values { continuation.finish() }
    }

    /// Same rule as `load()`: a token without the email beside it is half a session and is never sent (a removal that failed on clear).
    func token() async throws -> String? {
        let token = try keychain.token()
        guard defaults.string(forKey: Self.emailKey) != nil else { return nil }
        return token
    }

    /// The email kept beside the token, readable even when the Keychain is not; `nil` when none.
    func storedEmail() async -> String? {
        defaults.string(forKey: Self.emailKey)
    }

    func save(_ session: Session) async throws {
        currentGeneration += 1
        try keychain.setToken(session.token)
        defaults.set(session.email, forKey: Self.emailKey)
        publish(.signedIn(User(email: session.email)))
    }

    func clear() async {
        currentGeneration += 1
        // A token that cannot be removed stays unusable: without the email, `token()` and `load()` treat it as half a session,
        // and the next `load()` retries the removal.
        try? keychain.removeToken()
        defaults.removeObject(forKey: Self.emailKey)
        publish(.signedOut)
        setProfile(nil)
    }

    func generation() async -> Int {
        currentGeneration
    }

    func clear(ifGenerationIs generation: Int) async -> Bool {
        guard currentGeneration == generation else { return false }
        await clear()
        return true
    }

    func save(_ session: Session, ifGenerationIs generation: Int) async throws -> Bool {
        guard currentGeneration == generation else { return false }
        try await save(session)
        return true
    }

    func updateEmail(_ email: String, ifGenerationIs generation: Int) async throws -> Bool {
        guard currentGeneration == generation else { return false }
        defaults.set(email, forKey: Self.emailKey)
        publish(.signedIn(User(email: email)))
        return true
    }
}

extension KeychainSessionStorage {
    func profile() async -> Profile? {
        currentProfile
    }

    func saveProfile(_ profile: Profile, ifGenerationIs generation: Int) async -> Bool {
        guard currentGeneration == generation else { return false }
        setProfile(profile)
        return true
    }

    func profileStates() async -> AsyncStream<Profile?> {
        let id = UUID()
        let (stream, continuation) = AsyncStream.makeStream(of: Profile?.self)
        continuation.yield(currentProfile)
        profileSubscribers[id] = continuation
        return stream
    }

    func states() async -> AsyncStream<SessionState> {
        // Read before subscribing, with no suspension in between, so no change is missed or repeated.
        let initial = await currentState()
        lastPublished = initial
        let id = UUID()
        let (stream, continuation) = AsyncStream.makeStream(of: SessionState.self)
        continuation.yield(initial)
        subscribers[id] = continuation
        return stream
    }

    /// Live subscriptions; one whose stream ended is removed on the next publish.
    var subscriberCount: Int {
        subscribers.count
    }
}

private extension KeychainSessionStorage {
    /// Publishes only a change, and drops a subscription whose stream ended.
    func setProfile(_ profile: Profile?) {
        guard profile != currentProfile else { return }
        currentProfile = profile
        for (id, continuation) in profileSubscribers {
            if case .terminated = continuation.yield(profile) { profileSubscribers[id] = nil }
        }
    }

    /// A read error never signs the user out (D44): fall back to the email kept beside the token.
    func currentState() async -> SessionState {
        let email: String?
        do {
            email = try await load()?.email
        } catch {
            email = await storedEmail()
        }
        return email.map { .signedIn(User(email: $0)) } ?? .signedOut
    }

    /// Skips a state subscribers already have, and drops a subscription whose stream ended (cancelled or released).
    func publish(_ state: SessionState) {
        guard state != lastPublished else { return }
        lastPublished = state
        for (id, continuation) in subscribers {
            if case .terminated = continuation.yield(state) { subscribers[id] = nil }
        }
    }
}
