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
/// With `holdingRead: n`, the n-th `notifications()` call (from 1) takes its result, then suspends until `release()`: a late answer can be simulated.
/// With `holdsMarkRead`, `markAllRead()` suspends until `releaseMarkRead()`.
/// With `holdsUpdate`, `updateSettings(_:)` suspends until `releaseUpdate()`.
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
    private var updateResults: [Result<NotificationSettings, AuthError>]
    private let holdingRead: Int?
    private var readCount = 0
    private let holdsMarkRead: Bool
    private var markContinuation: CheckedContinuation<Void, Never>?
    /// Yields once when `markAllRead()` starts waiting.
    nonisolated let markStarted: AsyncStream<Void>
    private let markStartedContinuation: AsyncStream<Void>.Continuation
    private let holdsUpdate: Bool
    private var updateContinuation: CheckedContinuation<Void, Never>?
    /// Yields once when `updateSettings(_:)` starts waiting.
    nonisolated let updateStarted: AsyncStream<Void>
    private let updateStartedContinuation: AsyncStream<Void>.Continuation
    private var heldContinuation: CheckedContinuation<Void, Never>?
    /// Yields once when the first read starts waiting.
    nonisolated let heldCallStarted: AsyncStream<Void>
    private let startedContinuation: AsyncStream<Void>.Continuation

    /// `updateResults`, when given, answer the updates in order (the last one again); else `updateResult` nil answers each update with the matrix it received.
    init(
        listResults: [Result<NotificationList, AuthError>] = [.success(NotificationList(items: [], unreadCount: 0))],
        markReadResult: Result<Void, AuthError> = .success(()),
        settingsResults: [Result<NotificationSettings, AuthError>] = [.success(NotificationSettings(newSignIn: .allOn, deviceLoggedOut: .allOn))],
        updateResult: Result<NotificationSettings, AuthError>? = nil,
        updateResults: [Result<NotificationSettings, AuthError>] = [],
        holdingRead: Int? = nil,
        holdsMarkRead: Bool = false,
        holdsUpdate: Bool = false
    ) {
        (heldCallStarted, startedContinuation) = AsyncStream.makeStream()
        (markStarted, markStartedContinuation) = AsyncStream.makeStream()
        (updateStarted, updateStartedContinuation) = AsyncStream.makeStream()
        self.holdsUpdate = holdsUpdate
        self.holdingRead = holdingRead
        self.holdsMarkRead = holdsMarkRead
        self.listResults = listResults
        self.markReadResult = markReadResult
        self.settingsResults = settingsResults
        self.updateResult = updateResult
        self.updateResults = updateResults
    }

    func notifications() async throws(AuthError) -> NotificationList {
        calls.append(.notifications)
        let result = next(&listResults)
        readCount += 1
        if readCount == holdingRead {
            await withCheckedContinuation { continuation in
                heldContinuation = continuation
                startedContinuation.yield()
            }
        }
        return try result.get()
    }

    func markAllRead() async throws(AuthError) {
        calls.append(.markAllRead)
        if holdsMarkRead {
            await withCheckedContinuation { continuation in
                markContinuation = continuation
                markStartedContinuation.yield()
            }
        }
        try markReadResult.get()
    }

    func settings() async throws(AuthError) -> NotificationSettings {
        calls.append(.settings)
        return try next(&settingsResults).get()
    }

    func updateSettings(_ settings: NotificationSettings) async throws(AuthError) -> NotificationSettings {
        calls.append(.updateSettings(settings))
        if holdsUpdate {
            await withCheckedContinuation { continuation in
                updateContinuation = continuation
                updateStartedContinuation.yield()
            }
        }
        if !updateResults.isEmpty { return try (updateResults.count > 1 ? updateResults.removeFirst() : updateResults[0]).get() }
        return try (updateResult ?? .success(settings)).get()
    }

    /// Resumes the held update.
    func releaseUpdate() {
        updateContinuation?.resume()
        updateContinuation = nil
    }

    /// Resumes the held mark-read.
    func releaseMarkRead() {
        markContinuation?.resume()
        markContinuation = nil
    }

    /// Resumes the held read.
    func release() {
        heldContinuation?.resume()
        heldContinuation = nil
    }

    private func next<T>(_ results: inout [T]) -> T {
        results.count > 1 ? results.removeFirst() : results[0]
    }
}
