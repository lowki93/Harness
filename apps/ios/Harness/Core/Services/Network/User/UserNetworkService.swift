import Foundation

/// Reports failures as `AuthError`; a rejected token means the session is over (D56).
protocol UserNetworkService: Sendable {
    func me() async throws(AuthError) -> User
}

struct DefaultUserNetworkService: UserNetworkService {
    private let apiClient: any APIClient
    private let decoder: JSONDecoder

    init(apiClient: any APIClient, decoder: JSONDecoder) {
        self.apiClient = apiClient
        self.decoder = decoder
    }

    func me() async throws(AuthError) -> User {
        do {
            let data = try await apiClient.send(UserEndpoint.me)
            return try decoder.decode(UserAPIModel.self, from: data).toModel()
        } catch let error as APIError {
            throw AuthError(sessionError: error)
        } catch {
            throw .unexpected
        }
    }
}

private extension AuthError {
    /// Like the shared mapping, except any other 401 means the stored session is no longer valid.
    init(sessionError error: APIError) {
        self = switch error {
        case .httpStatus(401, "session_expired"): .sessionExpired
        case .httpStatus(401, _): .signedOut
        default: AuthError(error)
        }
    }
}
