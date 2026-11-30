import Foundation
@testable import Harness

/// Replays fixed results and records the calls, so the repository is tested without a network.
/// A held call suspends until `release()`, so a late result can be simulated deterministically.
actor AuthNetworkServiceMock: AuthNetworkService {
    enum Call: Equatable {
        case signUp(email: String, password: String)
        case logIn(email: String, password: String)
        case logOut(token: String)
        case me(token: String)
    }

    enum Held {
        case me
        case logOut
    }

    private(set) var calls: [Call] = []
    /// Yields once each time a held call starts waiting.
    nonisolated let heldCallStarted: AsyncStream<Void>
    private let sessionResult: Result<Session, any Error>
    private let logOutResult: Result<Void, any Error>
    private let meResult: Result<User, any Error>
    private let held: Held?
    private let startedContinuation: AsyncStream<Void>.Continuation
    private var heldContinuation: CheckedContinuation<Void, Never>?

    init(
        sessionResult: Result<Session, any Error> = .success(Session(token: "tok_abc123", email: "ada@example.com")),
        logOutResult: Result<Void, any Error> = .success(()),
        meResult: Result<User, any Error> = .success(User(email: "ada@example.com")),
        holds held: Held? = nil
    ) {
        (heldCallStarted, startedContinuation) = AsyncStream.makeStream()
        self.held = held
        self.sessionResult = sessionResult
        self.logOutResult = logOutResult
        self.meResult = meResult
    }

    func signUp(email: String, password: String) async throws -> Session {
        calls.append(.signUp(email: email, password: password))
        return try sessionResult.get()
    }

    func logIn(email: String, password: String) async throws -> Session {
        calls.append(.logIn(email: email, password: password))
        return try sessionResult.get()
    }

    func logOut(token: String) async throws {
        calls.append(.logOut(token: token))
        if held == .logOut { await hold() }
        try logOutResult.get()
    }

    func me(token: String) async throws -> User {
        calls.append(.me(token: token))
        if held == .me { await hold() }
        return try meResult.get()
    }

    /// Resumes the held call.
    func release() {
        heldContinuation?.resume()
        heldContinuation = nil
    }

    private func hold() async {
        await withCheckedContinuation { continuation in
            heldContinuation = continuation
            startedContinuation.yield()
        }
    }
}
