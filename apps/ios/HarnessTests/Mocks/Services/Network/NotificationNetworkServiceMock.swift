import Foundation
@testable import Harness

/// Replays fixed results and records the calls, so the repository is tested without a network.
actor NotificationNetworkServiceMock: NotificationNetworkService {
    enum Call: Equatable {
        case notifications
        case markAllRead
        case settings
        case updateSettings(NotificationSettings)
    }

    private(set) var calls: [Call] = []
    private let listResult: Result<NotificationList, AuthError>
    private let markReadResult: Result<Void, AuthError>
    private let settingsResult: Result<NotificationSettings, AuthError>

    init(
        listResult: Result<NotificationList, AuthError> = .success(NotificationList(items: [], unreadCount: 0)),
        markReadResult: Result<Void, AuthError> = .success(()),
        settingsResult: Result<NotificationSettings, AuthError> = .success(NotificationSettings(newSignIn: .allOn, deviceLoggedOut: .allOn))
    ) {
        self.listResult = listResult
        self.markReadResult = markReadResult
        self.settingsResult = settingsResult
    }

    func notifications() async throws(AuthError) -> NotificationList {
        calls.append(.notifications)
        return try listResult.get()
    }

    func markAllRead() async throws(AuthError) {
        calls.append(.markAllRead)
        try markReadResult.get()
    }

    func settings() async throws(AuthError) -> NotificationSettings {
        calls.append(.settings)
        return try settingsResult.get()
    }

    func updateSettings(_ settings: NotificationSettings) async throws(AuthError) -> NotificationSettings {
        calls.append(.updateSettings(settings))
        return try settingsResult.get()
    }
}
