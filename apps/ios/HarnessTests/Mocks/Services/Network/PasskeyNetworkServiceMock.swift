import Foundation
@testable import Harness

/// Replays a fixed result and records the calls, so the repository is tested without a network.
/// With `holds`, a call suspends after being recorded until `release()`, so a late answer can be simulated.
actor PasskeyNetworkServiceMock: PasskeyNetworkService {
    enum Call: Equatable {
        case twoFactorStatus
    }

    private(set) var calls: [Call] = []
    private let twoFactorResult: Result<TwoFactorStatus, AuthError>
    private let holds: Bool
    /// Yields once each time a held call starts waiting.
    nonisolated let heldCallStarted: AsyncStream<Void>
    private let startedContinuation: AsyncStream<Void>.Continuation
    private var heldContinuation: CheckedContinuation<Void, Never>?

    init(twoFactorResult: Result<TwoFactorStatus, AuthError> = .success(TwoFactorStatus(passkeyCount: 0)), holds: Bool = false) {
        (heldCallStarted, startedContinuation) = AsyncStream.makeStream()
        self.holds = holds
        self.twoFactorResult = twoFactorResult
    }

    func twoFactorStatus() async throws(AuthError) -> TwoFactorStatus {
        calls.append(.twoFactorStatus)
        await holdIfNeeded()
        return try twoFactorResult.get()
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
