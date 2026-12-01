import Foundation
@testable import Harness

/// Replays fixed results and records the calls, so the repository is tested without a network.
/// A held call suspends until `release()`, so a late result can be simulated deterministically.
actor AuthNetworkServiceMock: AuthNetworkService {
    enum Call: Equatable {
        case signUp(email: Email, password: Password)
        case logIn(email: Email, password: String)
        case logOut
    }

    enum Held {
        case logIn
        case logOut
    }

    private(set) var calls: [Call] = []
    /// Yields once each time a held call starts waiting.
    nonisolated let heldCallStarted: AsyncStream<Void>
    private let sessionResult: Result<Session, AuthError>
    private let logOutResult: Result<Void, AuthError>
    private let held: Held?
    private let startedContinuation: AsyncStream<Void>.Continuation
    private var heldContinuation: CheckedContinuation<Void, Never>?

    init(
        sessionResult: Result<Session, AuthError> = .success(Session(token: "tok_abc123", email: "ada@example.com")),
        logOutResult: Result<Void, AuthError> = .success(()),
        holds held: Held? = nil
    ) {
        (heldCallStarted, startedContinuation) = AsyncStream.makeStream()
        self.held = held
        self.sessionResult = sessionResult
        self.logOutResult = logOutResult
    }

    func signUp(email: Email, password: Password) async throws(AuthError) -> Session {
        calls.append(.signUp(email: email, password: password))
        return try sessionResult.get()
    }

    func logIn(email: Email, password: String) async throws(AuthError) -> Session {
        calls.append(.logIn(email: email, password: password))
        if held == .logIn { await hold() }
        return try sessionResult.get()
    }

    func logOut() async throws(AuthError) {
        calls.append(.logOut)
        if held == .logOut { await hold() }
        try logOutResult.get()
    }

    /// Resumes the held call.
    func release() {
        heldContinuation?.resume()
        heldContinuation = nil
    }
}

private extension AuthNetworkServiceMock {
    func hold() async {
        await withCheckedContinuation { continuation in
            heldContinuation = continuation
            startedContinuation.yield()
        }
    }
}
