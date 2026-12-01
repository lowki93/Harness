import Foundation

/// The auth actions: sign up and log in save the session and return nothing, log out ends it (D57).
/// The signed-in user is read from `UserRepository`.
protocol AuthRepository: Sendable {
    func signUp(email: Email, password: Password) async throws(AuthError)
    func logIn(email: Email, password: String) async throws(AuthError)
    /// Always clears the local session, even when the API call fails.
    func logOut() async
}

final class DefaultAuthRepository: AuthRepository {
    private let networkService: any AuthNetworkService
    private let storage: any SessionStorage

    init(networkService: any AuthNetworkService, storage: any SessionStorage) {
        self.networkService = networkService
        self.storage = storage
    }

    func signUp(email: Email, password: Password) async throws(AuthError) {
        try await save { () async throws(AuthError) in try await networkService.signUp(email: email, password: password) }
    }

    func logIn(email: Email, password: String) async throws(AuthError) {
        try await save { () async throws(AuthError) in try await networkService.logIn(email: email, password: password) }
    }

    func logOut() async {
        // The client adds the token, so the API is called before the local session goes (D48).
        // Whatever the outcome, even an unreadable store, the local session is cleared.
        if (try? await storage.load()) != nil {
            try? await networkService.logOut()
        }
        await storage.clear()
    }
}

private extension DefaultAuthRepository {
    /// Read before the request, so a log out or another session saved while it is in flight makes its response stale:
    /// a stale response is dropped and never signs anyone in (D16).
    func save(_ request: () async throws(AuthError) -> Session) async throws(AuthError) {
        let startedAt = await storage.generation()
        let session = try await request()
        do {
            _ = try await storage.save(session, ifGenerationIs: startedAt)
        } catch {
            throw .unexpected
        }
    }
}
