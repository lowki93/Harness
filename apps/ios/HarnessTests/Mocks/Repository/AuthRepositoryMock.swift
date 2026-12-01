import Foundation
@testable import Harness

/// Replays fixed results and records the calls, so view models are tested without a repository.
/// A held call suspends until `release()`, so a late result can be simulated deterministically.
actor AuthRepositoryMock: AuthRepository {
    enum Call: Equatable {
        case signUp(email: Email, password: Password)
        case logIn(email: Email, password: String)
        case logOut
    }

    private(set) var calls: [Call] = []
    /// Yields once each time a held call starts waiting.
    nonisolated let heldCallStarted: AsyncStream<Void>

    private let startedContinuation: AsyncStream<Void>.Continuation
    private let authResult: Result<Void, AuthError>
    private let holdsAuthentication: Bool
    private let holdsLogOut: Bool
    private var heldContinuation: CheckedContinuation<Void, Never>?

    init(
        authResult: Result<Void, AuthError> = .success(()),
        holdsAuthentication: Bool = false,
        holdsLogOut: Bool = false
    ) {
        (heldCallStarted, startedContinuation) = AsyncStream.makeStream()
        self.authResult = authResult
        self.holdsAuthentication = holdsAuthentication
        self.holdsLogOut = holdsLogOut
    }

    func signUp(email: Email, password: Password) async throws(AuthError) {
        calls.append(.signUp(email: email, password: password))
        if holdsAuthentication { await hold() }
        try authResult.get()
    }

    func logIn(email: Email, password: String) async throws(AuthError) {
        calls.append(.logIn(email: email, password: password))
        if holdsAuthentication { await hold() }
        try authResult.get()
    }

    func logOut() async {
        calls.append(.logOut)
        if holdsLogOut { await hold() }
    }

    /// Resumes the held call.
    func release() {
        heldContinuation?.resume()
        heldContinuation = nil
    }
}

private extension AuthRepositoryMock {
    func hold() async {
        await withCheckedContinuation { continuation in
            heldContinuation = continuation
            startedContinuation.yield()
        }
    }
}
