import Foundation

/// Reports failures as `AuthError`; a rejected token means the session is over (D56).
protocol PasskeyNetworkService: Sendable {
    /// `200`: how many passkeys the user has, so the app shows whether two-factor is on.
    func twoFactorStatus() async throws(AuthError) -> TwoFactorStatus
}

struct DefaultPasskeyNetworkService: PasskeyNetworkService {
    private let apiClient: any APIClient
    private let decoder: JSONDecoder

    init(apiClient: any APIClient, decoder: JSONDecoder) {
        self.apiClient = apiClient
        self.decoder = decoder
    }

    func twoFactorStatus() async throws(AuthError) -> TwoFactorStatus {
        do {
            let data = try await apiClient.send(PasskeyEndpoint.passkeys)
            return try decoder.decode(PasskeysResponseAPIModel.self, from: data).toModel()
        } catch let error as APIError {
            throw AuthError(sessionError: error)
        } catch {
            throw .unexpected
        }
    }
}
