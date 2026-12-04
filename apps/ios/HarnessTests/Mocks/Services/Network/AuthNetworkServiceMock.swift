import Foundation
@testable import Harness

/// Replays fixed results and records the calls, so the repository is tested without a network.
/// A held call suspends until `release()`, so a late result can be simulated deterministically.
actor AuthNetworkServiceMock: AuthNetworkService {
    enum Call: Equatable {
        case signUp(email: Email, password: Password)
        case logIn(email: Email, password: String)
        case logOut
        case verify(token: String, code: VerificationCode)
        case resendVerification(token: String)
        case requestPasswordReset(email: Email)
        case confirmPasswordReset(token: String, code: VerificationCode, newPassword: Password)
    }

    enum Held {
        case logIn
        case logOut
    }

    private(set) var calls: [Call] = []
    /// Yields once each time a held call starts waiting.
    nonisolated let heldCallStarted: AsyncStream<Void>
    private let signUpResult: Result<PendingVerification, AuthError>
    private let logInResult: Result<LogInResult, AuthError>
    private let verifyResult: Result<Session, AuthError>
    private let resendResult: Result<Void, AuthError>
    private let logOutResult: Result<Void, AuthError>
    private let requestResetResult: Result<[String], AuthError>
    private let held: Held?
    private let startedContinuation: AsyncStream<Void>.Continuation
    private var heldContinuation: CheckedContinuation<Void, Never>?

    init(
        sessionResult: Result<Session, AuthError> = .success(Session(token: "tok_abc123", email: "ada@example.com")),
        signUpResult: Result<PendingVerification, AuthError> = .success(PendingVerification(email: "ada@example.com", token: "vt_abc123")),
        logInResult: Result<LogInResult, AuthError>? = nil,
        resendResult: Result<Void, AuthError> = .success(()),
        logOutResult: Result<Void, AuthError> = .success(()),
        resetTokens: Result<[String], AuthError> = .success(["rt_abc123"]),
        holds held: Held? = nil
    ) {
        (heldCallStarted, startedContinuation) = AsyncStream.makeStream()
        self.held = held
        self.signUpResult = signUpResult
        // A session result stands for log in and verify; `logInResult` overrides log in only.
        self.logInResult = logInResult ?? sessionResult.map(LogInResult.session)
        self.verifyResult = sessionResult
        self.resendResult = resendResult
        self.logOutResult = logOutResult
        requestResetResult = resetTokens
    }

    func signUp(email: Email, password: Password) async throws(AuthError) -> PendingVerification {
        calls.append(.signUp(email: email, password: password))
        return try signUpResult.get()
    }

    func logIn(email: Email, password: String) async throws(AuthError) -> LogInResult {
        calls.append(.logIn(email: email, password: password))
        if held == .logIn { await hold() }
        return try logInResult.get()
    }

    func verify(token: String, code: VerificationCode) async throws(AuthError) -> Session {
        calls.append(.verify(token: token, code: code))
        return try verifyResult.get()
    }

    func resendVerification(token: String) async throws(AuthError) {
        calls.append(.resendVerification(token: token))
        try resendResult.get()
    }

    /// Each request answers the next token of the list, then keeps answering the last one.
    func requestPasswordReset(email: Email) async throws(AuthError) -> String {
        let previousRequests = calls.filter { if case .requestPasswordReset = $0 { true } else { false } }.count
        calls.append(.requestPasswordReset(email: email))
        let tokens = try requestResetResult.get()
        return tokens[min(previousRequests, tokens.count - 1)]
    }

    func confirmPasswordReset(token: String, code: VerificationCode, newPassword: Password) async throws(AuthError) -> Session {
        calls.append(.confirmPasswordReset(token: token, code: code, newPassword: newPassword))
        return try verifyResult.get()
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
