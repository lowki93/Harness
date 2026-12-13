import Foundation
@testable import Harness

/// Replays fixed results and records the calls, so the repository is tested without a network.
/// With `holds`, a call suspends after being recorded until `release()`, so a late answer can be simulated.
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
    private let holds: Bool
    /// Yields once each time a held call starts waiting.
    nonisolated let heldCallStarted: AsyncStream<Void>
    private let startedContinuation: AsyncStream<Void>.Continuation
    private var heldContinuation: CheckedContinuation<Void, Never>?

    init(
        listResult: Result<NotificationList, AuthError> = .success(NotificationList(items: [], unreadCount: 0)),
        markReadResult: Result<Void, AuthError> = .success(()),
        settingsResult: Result<NotificationSettings, AuthError> = .success(NotificationSettings(newSignIn: .allOn, deviceLoggedOut: .allOn)),
        holds: Bool = false
    ) {
        (heldCallStarted, startedContinuation) = AsyncStream.makeStream()
        self.holds = holds
        self.listResult = listResult
        self.markReadResult = markReadResult
        self.settingsResult = settingsResult
    }

    func notifications() async throws(AuthError) -> NotificationList {
        calls.append(.notifications)
        await holdIfNeeded()
        return try listResult.get()
    }

    func markAllRead() async throws(AuthError) {
        calls.append(.markAllRead)
        await holdIfNeeded()
        try markReadResult.get()
    }

    func settings() async throws(AuthError) -> NotificationSettings {
        calls.append(.settings)
        await holdIfNeeded()
        return try settingsResult.get()
    }

    func updateSettings(_ settings: NotificationSettings) async throws(AuthError) -> NotificationSettings {
        calls.append(.updateSettings(settings))
        await holdIfNeeded()
        return try settingsResult.get()
    }

    /// Resumes the held call.
    func release() {
        heldContinuation?.resume()
        heldContinuation = nil
    }

    private func holdIfNeeded() async {
        guard holds else { return }
        await withCheckedContinuation { continuation in
            heldContinuation = continuation
            startedContinuation.yield()
        }
    }
}
