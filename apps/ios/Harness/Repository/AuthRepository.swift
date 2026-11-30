import Foundation

/// Domain failures the screens map to copy.
enum AuthError: Error, Equatable {
    case invalidInput
    case emailTaken
    case invalidCredentials
    case tooManyAttempts
    /// The stored session expired on the server (shows the expired message).
    case sessionExpired
    /// No session, or the server rejected it for another reason (back to Log in silently).
    case signedOut
    /// The server could not be reached; the stored session is kept.
    case transport
    case unexpected
}

/// Single facade for sign up, log in, log out and the stored session.
protocol AuthRepository: Sendable {
    func signUp(email: String, password: String) async throws(AuthError) -> User
    func logIn(email: String, password: String) async throws(AuthError) -> User
    /// Always clears the local session, even when the API call fails.
    func logOut() async
    /// The user from local storage, without any request (works offline).
    func storedUser() async -> User?
    /// Checks the stored session against the API.
    func verifySession() async throws(AuthError) -> User
}

actor DefaultAuthRepository: AuthRepository {
    private let networkService: any AuthNetworkService
    private let storage: any SessionStorage
    /// Bumped on every save and clear, so a late verification can tell its session was replaced (D16).
    private var generation = 0

    init(networkService: any AuthNetworkService, storage: any SessionStorage) {
        self.networkService = networkService
        self.storage = storage
    }

    func signUp(email: String, password: String) async throws(AuthError) -> User {
        let session = try await open { try await networkService.signUp(email: email, password: password) }
        return User(email: session.email)
    }

    func logIn(email: String, password: String) async throws(AuthError) -> User {
        let session = try await open { try await networkService.logIn(email: email, password: password) }
        return User(email: session.email)
    }

    func logOut() async {
        // Clear first: a killed app must not revive the session; the API call uses the saved token.
        // A read error still logs out: the local session is cleared either way.
        let session = try? await storage.load()
        await clearSession()
        if let session {
            try? await networkService.logOut(token: session.token)
        }
    }

    func storedUser() async -> User? {
        // A read error never signs the user out (D44): fall back to the email kept beside the token.
        // verifySession() then reports the unreadable store as a transport error and the session stays.
        let email: String?
        do {
            email = try await storage.load()?.email
        } catch {
            email = await storage.storedEmail()
        }
        return email.map { User(email: $0) }
    }

    func verifySession() async throws(AuthError) -> User {
        // Before the first await, so a log out and log in during the load make this verification stale.
        let startedAt = generation
        let session: Session
        do {
            guard let stored = try await storage.load() else {
                throw AuthError.signedOut
            }
            session = stored
        } catch let error as AuthError {
            throw error
        } catch {
            // Like a transport error: the session stays and the user stays signed in.
            throw .transport
        }
        do {
            return try await networkService.me(token: session.token)
        } catch let error as APIError {
            if case .httpStatus(401, let code) = error {
                if generation == startedAt {
                    await clearSession()
                }
                throw code == "session_expired" ? .sessionExpired : .signedOut
            }
            throw Self.map(error)
        } catch {
            throw .unexpected
        }
    }

    private func open(_ request: () async throws -> Session) async throws(AuthError) -> Session {
        let session: Session
        do {
            session = try await request()
        } catch let error as APIError {
            throw Self.map(error)
        } catch {
            throw .unexpected
        }
        do {
            generation += 1
            try await storage.save(session)
        } catch {
            throw .unexpected
        }
        return session
    }

    private func clearSession() async {
        generation += 1
        await storage.clear()
    }

    private static func map(_ error: APIError) -> AuthError {
        switch error {
        case .transport:
            .transport
        case .httpStatus(_, let code):
            switch code {
            case "invalid_input": .invalidInput
            case "email_taken": .emailTaken
            case "too_many_attempts": .tooManyAttempts
            case "unauthenticated": .invalidCredentials
            case "session_expired": .sessionExpired
            default: .unexpected
            }
        case .invalidURL, .invalidResponse:
            .unexpected
        }
    }
}
