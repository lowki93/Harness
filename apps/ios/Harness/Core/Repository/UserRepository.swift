import Foundation

/// The signed-in user, from local storage or checked against the API (D57).
protocol UserRepository: Sendable {
    /// The user from local storage, without any request (works offline).
    func currentUser() async -> User?
    /// Checks the stored session against the API and returns the user.
    /// An expired or rejected session is cleared; a transport error keeps it.
    func refreshCurrentUser() async throws(AuthError) -> User
    /// Why the last refresh ended the session, once: the next call returns `nil` (D58).
    func consumeSignOutReason() async -> SignOutReason?
    /// The session state first, then every change: signed in on save, signed out on clear (D59).
    func sessionStates() async -> AsyncStream<SessionState>
}

actor DefaultUserRepository: UserRepository {
    private let networkService: any UserNetworkService
    private let storage: any SessionStorage
    /// Kept in memory only: it is not a stored fact, just a message for the next Log in screen.
    private var signOutReason: SignOutReason?

    init(networkService: any UserNetworkService, storage: any SessionStorage) {
        self.networkService = networkService
        self.storage = storage
    }

    func currentUser() async -> User? {
        // A read error never signs the user out (D44): fall back to the email kept beside the token.
        // refreshCurrentUser() then reports the unreadable store as a transport error and the session stays.
        let email: String?
        do {
            email = try await storage.load()?.email
        } catch {
            email = await storage.storedEmail()
        }
        return email.map { User(email: $0) }
    }

    func refreshCurrentUser() async throws(AuthError) -> User {
        // Read before the first load, so a log out and log in during the call make this refresh stale (D16).
        let startedAt = await storage.generation()
        do {
            guard try await storage.load() != nil else {
                throw AuthError.signedOut
            }
        } catch let error as AuthError {
            throw error
        } catch {
            // Like a transport error: the session stays and the user stays signed in.
            throw .transport
        }
        do {
            return try await networkService.me()
        } catch {
            if error == .sessionExpired || error == .signedOut {
                let didClear = await storage.clear(ifGenerationIs: startedAt)
                // Only a refresh that really ended the session explains the sign-out; a silent one records nothing.
                if didClear, error == .sessionExpired { signOutReason = .sessionExpired }
            }
            throw error
        }
    }

    func sessionStates() async -> AsyncStream<SessionState> {
        await storage.states()
    }

    func consumeSignOutReason() async -> SignOutReason? {
        defer { signOutReason = nil }
        return signOutReason
    }
}
