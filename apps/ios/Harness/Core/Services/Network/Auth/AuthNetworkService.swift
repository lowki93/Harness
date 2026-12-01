import Foundation

/// Calls the auth endpoints and reports failures as `AuthError`: the repository never sees `APIError` (D56).
protocol AuthNetworkService: Sendable {
    func signUp(email: Email, password: Password) async throws(AuthError) -> Session
    func logIn(email: Email, password: String) async throws(AuthError) -> Session
    func logOut() async throws(AuthError)
}

struct DefaultAuthNetworkService: AuthNetworkService {
    private let apiClient: any APIClient
    private let decoder: JSONDecoder

    init(apiClient: any APIClient, decoder: JSONDecoder) {
        self.apiClient = apiClient
        self.decoder = decoder
    }

    func signUp(email: Email, password: Password) async throws(AuthError) -> Session {
        try await session(for: .signUp(email: email, password: password))
    }

    func logIn(email: Email, password: String) async throws(AuthError) -> Session {
        try await session(for: .logIn(email: email, password: password))
    }

    func logOut() async throws(AuthError) {
        do {
            _ = try await apiClient.send(AuthEndpoint.logOut)
        } catch {
            throw AuthError(error)
        }
    }
}

private extension DefaultAuthNetworkService {
    func session(for endpoint: AuthEndpoint) async throws(AuthError) -> Session {
        do {
            let data = try await apiClient.send(endpoint)
            return try decoder.decode(SessionAPIModel.self, from: data).toModel()
        } catch let error as APIError {
            throw AuthError(error)
        } catch {
            throw .unexpected
        }
    }
}
