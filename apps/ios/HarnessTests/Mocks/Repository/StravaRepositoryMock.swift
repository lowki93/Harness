import Foundation
@testable import Harness

/// Replays fixed results and records the calls, so view models are tested without a repository.
/// `statusResults` answer the reads in order, the last one again and again.
/// With `holdsConnect`, `connect` suspends after being recorded until `release()`, like a request still running.
actor StravaRepositoryMock: StravaRepository {
    enum Call: Equatable {
        case status
        case connect(code: String, scope: String)
        case disconnect
    }

    private(set) var calls: [Call] = []
    private var statusResults: [Result<StravaStatus, AuthError>]
    private let connectResult: Result<Void, AuthError>
    private let disconnectResult: Result<Void, AuthError>
    private let holdsConnect: Bool
    /// Yields once when a held `connect` starts waiting.
    nonisolated let connectStarted: AsyncStream<Void>
    private let startedContinuation: AsyncStream<Void>.Continuation
    private var heldContinuation: CheckedContinuation<Void, Never>?

    init(
        statusResults: [Result<StravaStatus, AuthError>] = [.success(.connected)],
        connectResult: Result<Void, AuthError> = .success(()),
        disconnectResult: Result<Void, AuthError> = .success(()),
        holdsConnect: Bool = false
    ) {
        (connectStarted, startedContinuation) = AsyncStream.makeStream()
        self.statusResults = statusResults
        self.connectResult = connectResult
        self.disconnectResult = disconnectResult
        self.holdsConnect = holdsConnect
    }

    func status() async throws(AuthError) -> StravaStatus {
        calls.append(.status)
        return try (statusResults.count > 1 ? statusResults.removeFirst() : statusResults[0]).get()
    }

    func connect(code: String, scope: String) async throws(AuthError) {
        calls.append(.connect(code: code, scope: scope))
        if holdsConnect {
            await withCheckedContinuation { continuation in
                heldContinuation = continuation
                startedContinuation.yield()
            }
        }
        try connectResult.get()
    }

    func disconnect() async throws(AuthError) {
        calls.append(.disconnect)
        try disconnectResult.get()
    }

    /// Resumes the held `connect`.
    func release() {
        heldContinuation?.resume()
        heldContinuation = nil
    }
}
