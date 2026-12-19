import Foundation

/// Reports failures as `AuthError`; a rejected token means the session is over (D56).
protocol StravaNetworkService: Sendable {
    /// `200`: unavailable, disconnected with the mobile authorize URL (no `state`), or connected.
    func status() async throws(AuthError) -> StravaStatus
    /// `204`: the code was exchanged and the connection stored.
    func connect(code: String, scope: String) async throws(AuthError)
    /// `204`: the connection is forgotten, also when there was none.
    func disconnect() async throws(AuthError)
}

struct DefaultStravaNetworkService: StravaNetworkService {
    private let apiClient: any APIClient
    private let decoder: JSONDecoder

    init(apiClient: any APIClient, decoder: JSONDecoder) {
        self.apiClient = apiClient
        self.decoder = decoder
    }

    func status() async throws(AuthError) -> StravaStatus {
        do {
            let data = try await apiClient.send(StravaEndpoint.status)
            return try decoder.decode(StravaStatusAPIModel.self, from: data).toModel()
        } catch let error as APIError {
            throw AuthError(sessionError: error)
        } catch {
            throw .unexpected
        }
    }

    func connect(code: String, scope: String) async throws(AuthError) {
        try await send(StravaEndpoint.connect(code: code, scope: scope))
    }

    func disconnect() async throws(AuthError) {
        try await send(StravaEndpoint.disconnect)
    }
}

private extension DefaultStravaNetworkService {
    func send(_ endpoint: StravaEndpoint) async throws(AuthError) {
        do {
            _ = try await apiClient.send(endpoint)
        } catch {
            throw AuthError(sessionError: error)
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
