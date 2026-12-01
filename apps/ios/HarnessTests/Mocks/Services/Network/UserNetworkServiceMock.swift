import Foundation
@testable import Harness

/// Replays a fixed `me` result and records the calls, so the repository is tested without a network.
/// A held call suspends until `release()`, so a late result can be simulated deterministically.
actor UserNetworkServiceMock: UserNetworkService {
    enum Call: Equatable {
        case me
    }

    private(set) var calls: [Call] = []
    /// Yields once each time a held call starts waiting.
    nonisolated let heldCallStarted: AsyncStream<Void>
    private let meResult: Result<User, AuthError>
    private let holds: Bool
    private let startedContinuation: AsyncStream<Void>.Continuation
    private var heldContinuation: CheckedContinuation<Void, Never>?

    init(meResult: Result<User, AuthError> = .success(User(email: "ada@example.com")), holds: Bool = false) {
        (heldCallStarted, startedContinuation) = AsyncStream.makeStream()
        self.meResult = meResult
        self.holds = holds
    }

    func me() async throws(AuthError) -> User {
        calls.append(.me)
        if holds { await hold() }
        return try meResult.get()
    }

    /// Resumes the held call.
    func release() {
        heldContinuation?.resume()
        heldContinuation = nil
    }
}

private extension UserNetworkServiceMock {
    func hold() async {
        await withCheckedContinuation { continuation in
            heldContinuation = continuation
            startedContinuation.yield()
        }
    }
}
