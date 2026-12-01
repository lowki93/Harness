import Foundation
@testable import Harness

/// Replays fixed results and records the calls, so view models are tested without a repository.
actor UserRepositoryMock: UserRepository {
    enum Call: Equatable {
        case currentUser
        case refreshCurrentUser
        case consumeSignOutReason
        case sessionStates
    }

    private(set) var calls: [Call] = []
    private let states: AsyncStream<SessionState>
    private let statesContinuation: AsyncStream<SessionState>.Continuation
    private let currentUserValue: User?
    private let refreshResult: Result<User, AuthError>
    private let signOutReason: SignOutReason?

    init(
        currentUser: User? = nil,
        refreshResult: Result<User, AuthError> = .success(User(email: "ada@example.com")),
        signOutReason: SignOutReason? = nil
    ) {
        (states, statesContinuation) = AsyncStream.makeStream()
        self.currentUserValue = currentUser
        self.refreshResult = refreshResult
        self.signOutReason = signOutReason
    }

    func currentUser() async -> User? {
        calls.append(.currentUser)
        return currentUserValue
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
