import Foundation

/// Reports failures as `AuthError`; a rejected token means the session is over (D56).
protocol SessionNetworkService: Sendable {
    /// `200`: the signed-in devices, this one first.
    func sessions() async throws(AuthError) -> [Device]
    /// `204`, also when the session is already gone.
    func logOutSession(id: String) async throws(AuthError)
    /// `204`: every session but this one is ended.
    func logOutOtherSessions() async throws(AuthError)
}

struct DefaultSessionNetworkService: SessionNetworkService {
    private let apiClient: any APIClient
    private let decoder: JSONDecoder

    init(apiClient: any APIClient, decoder: JSONDecoder) {
        self.apiClient = apiClient
        self.decoder = decoder
    }

    func sessions() async throws(AuthError) -> [Device] {
        do {
            let data = try await apiClient.send(SessionEndpoint.sessions)
            return try decoder.decode(SessionsResponseAPIModel.self, from: data).toModel()
        } catch let error as APIError {
            throw AuthError(sessionError: error)
        } catch {
            throw .unexpected
        }
    }

    func logOutSession(id: String) async throws(AuthError) {
        try await send(.logOutSession(id: id))
    }

    func logOutOtherSessions() async throws(AuthError) {
        try await send(.logOutOtherSessions)
    }
}

private extension DefaultSessionNetworkService {
    func send(_ endpoint: SessionEndpoint) async throws(AuthError) {
        do {
            _ = try await apiClient.send(endpoint)
        } catch {
            throw AuthError(sessionError: error)
        }
    }
}
