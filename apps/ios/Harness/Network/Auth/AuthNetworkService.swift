import Foundation

protocol AuthNetworkService: Sendable {
    func signUp(email: String, password: String) async throws -> Session
    func logIn(email: String, password: String) async throws -> Session
    func logOut(token: String) async throws
    func me(token: String) async throws -> User
}

struct DefaultAuthNetworkService: AuthNetworkService {
    private let apiClient: any APIClient
    private let decoder: JSONDecoder

    init(apiClient: any APIClient, decoder: JSONDecoder) {
        self.apiClient = apiClient
        self.decoder = decoder
    }

    func signUp(email: String, password: String) async throws -> Session {
        let data = try await apiClient.send(AuthEndpoint.signUp(email: email, password: password))
        return try decoder.decode(SessionAPIModel.self, from: data).toModel()
    }

    func logIn(email: String, password: String) async throws -> Session {
        let data = try await apiClient.send(AuthEndpoint.logIn(email: email, password: password))
        return try decoder.decode(SessionAPIModel.self, from: data).toModel()
    }

    func logOut(token: String) async throws {
        _ = try await apiClient.send(AuthEndpoint.logOut(token: token))
    }

    func me(token: String) async throws -> User {
        let data = try await apiClient.send(AuthEndpoint.me(token: token))
        return try decoder.decode(MeAPIModel.self, from: data).toModel()
    }
}
