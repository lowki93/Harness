import Foundation

/// The notifications of the signed-in user and their delivery switches.
protocol NotificationRepository: Sendable {
    /// The 50 newest, newest first, and the unread count. A rejected session is ended like on any other call.
    func notifications() async throws(AuthError) -> NotificationList
    /// Marks every unread notification read.
    func markAllRead() async throws(AuthError)
    func settings() async throws(AuthError) -> NotificationSettings
    /// Saves the whole matrix and returns the saved one.
    func updateSettings(_ settings: NotificationSettings) async throws(AuthError) -> NotificationSettings
}

struct DefaultNotificationRepository: NotificationRepository {
    private let networkService: any NotificationNetworkService
    private let storage: any SessionStorage

    init(networkService: any NotificationNetworkService, storage: any SessionStorage) {
        self.networkService = networkService
        self.storage = storage
    }

    func notifications() async throws(AuthError) -> NotificationList {
        try await endingSessionOnRejection { () async throws(AuthError) in try await networkService.notifications() }
    }

    func markAllRead() async throws(AuthError) {
        try await endingSessionOnRejection { () async throws(AuthError) in try await networkService.markAllRead() }
    }

    func settings() async throws(AuthError) -> NotificationSettings {
        try await endingSessionOnRejection { () async throws(AuthError) in try await networkService.settings() }
    }

    func updateSettings(_ settings: NotificationSettings) async throws(AuthError) -> NotificationSettings {
        try await endingSessionOnRejection { () async throws(AuthError) in try await networkService.updateSettings(settings) }
    }
}

private extension DefaultNotificationRepository {
    /// A rejected session is ended, as on refresh, unless it changed since the call started; any other failure keeps it.
    /// No sign-out reason is recorded: the user repository owns it, and the next call that reaches it explains the end.
    func endingSessionOnRejection<Result>(
        _ operation: () async throws(AuthError) -> Result
    ) async throws(AuthError) -> Result {
        let startedAt = await storage.generation()
        do {
            return try await operation()
        } catch {
            switch error {
            case .sessionExpired, .signedOut: _ = await storage.clear(ifGenerationIs: startedAt)
            default: break
            }
            throw error
        }
    }
}
