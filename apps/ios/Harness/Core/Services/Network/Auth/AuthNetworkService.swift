import Foundation

protocol AuthNetworkService: Sendable {
    func signUp(email: Email, password: Password) async throws -> Session
    func logIn(email: Email, password: Password) async throws -> Session
    func logOut() async throws
    func me() async throws -> User
}

struct DefaultAuthNetworkService: AuthNetworkService {
    private let apiClient: any APIClient
    private let decoder: JSONDecoder

    init(apiClient: any APIClient, decoder: JSONDecoder) {
        self.apiClient = apiClient
        self.decoder = decoder
    }

    func signUp(email: Email, password: Password) async throws -> Session {
        let data = try await apiClient.send(AuthEndpoint.signUp(email: email, password: password))
        return try decoder.decode(SessionAPIModel.self, from: data).toModel()
    }

    func logIn(email: Email, password: Password) async throws -> Session {
        let data = try await apiClient.send(AuthEndpoint.logIn(email: email, password: password))
        return try decoder.decode(SessionAPIModel.self, from: data).toModel()
    }

    func logOut() async throws {
        _ = try await apiClient.send(AuthEndpoint.logOut)
    }

    func me() async throws -> User {
        let data = try await apiClient.send(AuthEndpoint.me)
        return try decoder.decode(MeAPIModel.self, from: data).toModel()
    }
}
