import Foundation
@testable import Harness

/// Replays fixed results and records the calls, so view models are tested without a repository.
actor UserRepositoryMock: UserRepository {
    enum Call: Equatable {
        case refreshCurrentUser
        case consumeSignOutReason
        case sessionStates
    }

    private(set) var calls: [Call] = []
    private let states: AsyncStream<SessionState>
    private let statesContinuation: AsyncStream<SessionState>.Continuation
    private let refreshResult: Result<User, AuthError>
    private let signOutReason: SignOutReason?

    init(
        refreshResult: Result<User, AuthError> = .success(User(email: "ada@example.com")),
        signOutReason: SignOutReason? = nil
    ) {
        (states, statesContinuation) = AsyncStream.makeStream()
        self.refreshResult = refreshResult
        self.signOutReason = signOutReason
    }

    func refreshCurrentUser() async throws(AuthError) -> User {
        calls.append(.refreshCurrentUser)
        return try refreshResult.get()
    }

    func sessionStates() async -> AsyncStream<SessionState> {
        calls.append(.sessionStates)
        return states
    }

    /// Publishes a state to the one subscriber.
    func emit(_ state: SessionState) {
        statesContinuation.yield(state)
    }

    /// Ends the published stream, so a subscriber's loop returns.
    func finishStates() {
        statesContinuation.finish()
    }

    func consumeSignOutReason() async -> SignOutReason? {
        calls.append(.consumeSignOutReason)
        return signOutReason
    }
}
