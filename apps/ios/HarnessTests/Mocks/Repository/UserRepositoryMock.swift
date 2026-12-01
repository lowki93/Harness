import Foundation
@testable import Harness

/// Replays fixed results and records the calls, so view models are tested without a repository.
/// A held refresh suspends until `release()`, so a late result can be simulated deterministically.
actor UserRepositoryMock: UserRepository {
    enum Call: Equatable {
        case currentUser
        case refreshCurrentUser
        case consumeSignOutReason
        case sessionStates
    }

    private(set) var calls: [Call] = []
    /// True when the refresh task was cancelled while the call was held.
    private(set) var refreshWasCancelled = false
    /// Yields once each time a held call starts waiting.
    nonisolated let heldCallStarted: AsyncStream<Void>

    private let startedContinuation: AsyncStream<Void>.Continuation
    private let states: AsyncStream<SessionState>
    private let statesContinuation: AsyncStream<SessionState>.Continuation
    private let currentUserValue: User?
    private let refreshResult: Result<User, AuthError>
    private let signOutReason: SignOutReason?
    private let holdsRefresh: Bool
    private var heldContinuation: CheckedContinuation<Void, Never>?

    init(
        currentUser: User? = nil,
        refreshResult: Result<User, AuthError> = .success(User(email: "ada@example.com")),
        signOutReason: SignOutReason? = nil,
        holdsRefresh: Bool = false
    ) {
        (heldCallStarted, startedContinuation) = AsyncStream.makeStream()
        (states, statesContinuation) = AsyncStream.makeStream()
        self.currentUserValue = currentUser
        self.refreshResult = refreshResult
        self.signOutReason = signOutReason
        self.holdsRefresh = holdsRefresh
    }

    func currentUser() async -> User? {
        calls.append(.currentUser)
        return currentUserValue
    }

    func refreshCurrentUser() async throws(AuthError) -> User {
        calls.append(.refreshCurrentUser)
        if holdsRefresh {
            await hold()
            refreshWasCancelled = Task.isCancelled
        }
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

    /// Resumes the held call.
    func release() {
        heldContinuation?.resume()
        heldContinuation = nil
    }
}

private extension UserRepositoryMock {
    func hold() async {
        await withCheckedContinuation { continuation in
            heldContinuation = continuation
            startedContinuation.yield()
        }
    }
}
