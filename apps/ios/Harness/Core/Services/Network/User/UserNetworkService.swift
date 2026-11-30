import Foundation

protocol UserNetworkService: Sendable {
    func me() async throws -> User
}

struct DefaultUserNetworkService: UserNetworkService {
    private let apiClient: any APIClient
    private let decoder: JSONDecoder

    init(apiClient: any APIClient, decoder: JSONDecoder) {
        self.apiClient = apiClient
        self.decoder = decoder
    }

    func me() async throws -> User {
        let data = try await apiClient.send(UserEndpoint.me)
        return try decoder.decode(UserAPIModel.self, from: data).toModel()
    }
}
