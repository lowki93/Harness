import Foundation
@testable import Harness

extension NotificationItem {
    static func fixture(
        id: String = "notification-1",
        kind: NotificationKind = .newSignIn,
        deviceLabel: String? = "Chrome on macOS",
        actorDeviceLabel: String? = nil,
        createdAt: Date = Date(timeIntervalSince1970: 1_797_084_120),
        isRead: Bool = false
    ) -> NotificationItem {
        NotificationItem(id: id, kind: kind, deviceLabel: deviceLabel, actorDeviceLabel: actorDeviceLabel, createdAt: createdAt, isRead: isRead)
    }
}

/// Replays fixed results and records the calls, so view models are tested without a repository.
/// Each result list answers its call in order, the last one again and again.
actor NotificationRepositoryMock: NotificationRepository {
    enum Call: Equatable {
        case notifications
        case markAllRead
        case settings
        case updateSettings(NotificationSettings)
    }

    private(set) var calls: [Call] = []
    private var listResults: [Result<NotificationList, AuthError>]
    private let markReadResult: Result<Void, AuthError>
    private var settingsResults: [Result<NotificationSettings, AuthError>]
    private let updateResult: Result<NotificationSettings, AuthError>?

    /// `updateResult` nil answers each update with the matrix it received.
    init(
        listResults: [Result<NotificationList, AuthError>] = [.success(NotificationList(items: [], unreadCount: 0))],
        markReadResult: Result<Void, AuthError> = .success(()),
        settingsResults: [Result<NotificationSettings, AuthError>] = [.success(NotificationSettings(newSignIn: .allOn, deviceLoggedOut: .allOn))],
        updateResult: Result<NotificationSettings, AuthError>? = nil
    ) {
        self.listResults = listResults
        self.markReadResult = markReadResult
        self.settingsResults = settingsResults
        self.updateResult = updateResult
    }

    func notifications() async throws(AuthError) -> NotificationList {
        calls.append(.notifications)
        return try next(&listResults).get()
    }

    func markAllRead() async throws(AuthError) {
        calls.append(.markAllRead)
        try markReadResult.get()
    }

    func settings() async throws(AuthError) -> NotificationSettings {
        calls.append(.settings)
        return try next(&settingsResults).get()
    }

    func updateSettings(_ settings: NotificationSettings) async throws(AuthError) -> NotificationSettings {
        calls.append(.updateSettings(settings))
        return try (updateResult ?? .success(settings)).get()
    }

    private func next<T>(_ results: inout [T]) -> T {
        results.count > 1 ? results.removeFirst() : results[0]
    }
}
