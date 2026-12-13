import Foundation

/// Reports failures as `AuthError`; a rejected token means the session is over (D56).
protocol NotificationNetworkService: Sendable {
    /// `200`: the 50 newest notifications and the unread count. No side effect.
    func notifications() async throws(AuthError) -> NotificationList
    /// `204`: every unread notification of the User is now read.
    func markAllRead() async throws(AuthError)
    /// `200`: the matrix; every switch is on for a User who never changed one.
    func settings() async throws(AuthError) -> NotificationSettings
    /// `200`: the saved matrix. A malformed body is `.invalidInput`.
    func updateSettings(_ settings: NotificationSettings) async throws(AuthError) -> NotificationSettings
}

struct DefaultNotificationNetworkService: NotificationNetworkService {
    private let apiClient: any APIClient
    private let decoder: JSONDecoder

    init(apiClient: any APIClient, decoder: JSONDecoder) {
        self.apiClient = apiClient
        self.decoder = decoder
    }

    func notifications() async throws(AuthError) -> NotificationList {
        do {
            let data = try await apiClient.send(NotificationEndpoint.list)
            return try decoder.decode(NotificationListAPIModel.self, from: data).toModel()
        } catch let error as APIError {
            throw AuthError(sessionError: error)
        } catch {
            throw .unexpected
        }
    }

    func markAllRead() async throws(AuthError) {
        do {
            _ = try await apiClient.send(NotificationEndpoint.markAllRead)
        } catch {
            throw AuthError(sessionError: error)
        }
    }

    func settings() async throws(AuthError) -> NotificationSettings {
        try await settings(from: .settings)
    }

    func updateSettings(_ settings: NotificationSettings) async throws(AuthError) -> NotificationSettings {
        try await self.settings(from: .updateSettings(settings))
    }
}

private extension DefaultNotificationNetworkService {
    func settings(from endpoint: NotificationEndpoint) async throws(AuthError) -> NotificationSettings {
        do {
            let data = try await apiClient.send(endpoint)
            return try decoder.decode(NotificationSettingsAPIModel.self, from: data).toModel()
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
