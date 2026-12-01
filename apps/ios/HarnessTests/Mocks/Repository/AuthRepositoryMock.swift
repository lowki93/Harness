import Foundation
@testable import Harness

/// Replays fixed results and records the calls, so view models are tested without a repository.
/// A held call suspends until `release()`, so a late result can be simulated deterministically.
actor AuthRepositoryMock: AuthRepository {
    enum Call: Equatable {
        case signUp(email: Email, password: Password)
        case logIn(email: Email, password: String)
        case logOut
        case storedUser
        case verifySession
    }

    private(set) var calls: [Call] = []
    /// True when the verification task was cancelled while the call was held.
    private(set) var verificationWasCancelled = false
    /// Yields once each time a held call starts waiting.
    nonisolated let heldCallStarted: AsyncStream<Void>

    private let startedContinuation: AsyncStream<Void>.Continuation
    private let authResult: Result<User, AuthError>
    private let storedUserValue: User?
    private let verifyResult: Result<User, AuthError>
    private let holdsAuthentication: Bool
    private let holdsVerification: Bool
    private let holdsLogOut: Bool
    private var heldContinuation: CheckedContinuation<Void, Never>?

    init(
        authResult: Result<User, AuthError> = .success(User(email: "ada@example.com")),
        storedUser: User? = nil,
        verifyResult: Result<User, AuthError> = .success(User(email: "ada@example.com")),
        holdsAuthentication: Bool = false,
        holdsVerification: Bool = false,
        holdsLogOut: Bool = false
    ) {
        (heldCallStarted, startedContinuation) = AsyncStream.makeStream()
        self.authResult = authResult
        self.storedUserValue = storedUser
        self.verifyResult = verifyResult
        self.holdsAuthentication = holdsAuthentication
        self.holdsVerification = holdsVerification
        self.holdsLogOut = holdsLogOut
    }

    func signUp(email: Email, password: Password) async throws(AuthError) -> User {
        calls.append(.signUp(email: email, password: password))
        if holdsAuthentication { await hold() }
        return try authResult.get()
    }

    func logIn(email: Email, password: String) async throws(AuthError) -> User {
        calls.append(.logIn(email: email, password: password))
        if holdsAuthentication { await hold() }
        return try authResult.get()
    }

    func logOut() async {
        calls.append(.logOut)
        if holdsLogOut { await hold() }
    }

    func storedUser() async -> User? {
        calls.append(.storedUser)
        return storedUserValue
    }

    func verifySession() async throws(AuthError) -> User {
        calls.append(.verifySession)
        if holdsVerification {
            await hold()
            verificationWasCancelled = Task.isCancelled
        }
        return try verifyResult.get()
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
