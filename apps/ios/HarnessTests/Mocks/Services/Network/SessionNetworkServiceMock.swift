import Foundation
@testable import Harness

/// Replays fixed results and records the calls, so the repository is tested without a network.
/// With `holds`, a call suspends after being recorded until `release()`, so a late answer can be simulated.
actor SessionNetworkServiceMock: SessionNetworkService {
    enum Call: Equatable {
        case sessions
        case logOutSession(id: String)
        case logOutOtherSessions
    }

    private(set) var calls: [Call] = []
    private let sessionsResult: Result<[Device], AuthError>
    private let changeResult: Result<Void, AuthError>
    private let holds: Bool
    /// Yields once each time a held call starts waiting.
    nonisolated let heldCallStarted: AsyncStream<Void>
    private let startedContinuation: AsyncStream<Void>.Continuation
    private var heldContinuation: CheckedContinuation<Void, Never>?

    /// `changeResult` answers the two calls that return nothing.
    init(
        sessionsResult: Result<[Device], AuthError> = .success([]),
        changeResult: Result<Void, AuthError> = .success(()),
        holds: Bool = false
    ) {
        (heldCallStarted, startedContinuation) = AsyncStream.makeStream()
        self.holds = holds
        self.sessionsResult = sessionsResult
        self.changeResult = changeResult
    }

    func sessions() async throws(AuthError) -> [Device] {
        calls.append(.sessions)
        await holdIfNeeded()
        return try sessionsResult.get()
    }

    func logOutSession(id: String) async throws(AuthError) {
        calls.append(.logOutSession(id: id))
        await holdIfNeeded()
        try changeResult.get()
    }

    func logOutOtherSessions() async throws(AuthError) {
        calls.append(.logOutOtherSessions)
        await holdIfNeeded()
        try changeResult.get()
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
