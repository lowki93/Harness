import Foundation
@testable import Harness

/// Replays fixed results and records the calls, so view models are tested without a repository.
/// A held call suspends until `release()`, so a late result can be simulated deterministically.
actor AuthRepositoryMock: AuthRepository {
    enum Call: Equatable {
        case signUp(email: Email, password: Password)
        case logIn(email: Email, password: String)
        case logOut
        case pendingEmail
        case verify(code: VerificationCode)
        case resendVerification
        case rememberResetEmail(String)
        case resetEmailPrefill
        case requestPasswordReset(email: Email)
        case pendingResetEmail
        case resetPassword(code: VerificationCode, newPassword: Password)
        case dropPasswordReset
    }

    private(set) var calls: [Call] = []
    /// Yields once each time a held call starts waiting.
    nonisolated let heldCallStarted: AsyncStream<Void>

    private let startedContinuation: AsyncStream<Void>.Continuation
    private let authResult: Result<AuthOutcome, AuthError>
    private let verifyResult: Result<Void, AuthError>
    private let resendResult: Result<Void, AuthError>
    private let email: String?
    private let requestResetResult: Result<Void, AuthError>
    private let resetPasswordResult: Result<Void, AuthError>
    private let resetEmail: String?
    private let prefill: String?
    private let holdsAuthentication: Bool
    private let holdsLogOut: Bool
    private var heldContinuation: CheckedContinuation<Void, Never>?

    init(
        authResult: Result<AuthOutcome, AuthError> = .success(.signedIn),
        verifyResult: Result<Void, AuthError> = .success(()),
        resendResult: Result<Void, AuthError> = .success(()),
        pendingEmail: String? = "ada@example.com",
        requestResetResult: Result<Void, AuthError> = .success(()),
        resetPasswordResult: Result<Void, AuthError> = .success(()),
        pendingResetEmail: String? = "ada@example.com",
        resetEmailPrefill: String? = nil,
        holdsAuthentication: Bool = false,
        holdsLogOut: Bool = false
    ) {
        (heldCallStarted, startedContinuation) = AsyncStream.makeStream()
        self.authResult = authResult
        self.verifyResult = verifyResult
        self.resendResult = resendResult
        email = pendingEmail
        self.requestResetResult = requestResetResult
        self.resetPasswordResult = resetPasswordResult
        resetEmail = pendingResetEmail
        prefill = resetEmailPrefill
        self.holdsAuthentication = holdsAuthentication
        self.holdsLogOut = holdsLogOut
    }

    func signUp(email: Email, password: Password) async throws(AuthError) -> AuthOutcome {
        calls.append(.signUp(email: email, password: password))
        if holdsAuthentication { await hold() }
        return try authResult.get()
    }

    func logIn(email: Email, password: String) async throws(AuthError) -> AuthOutcome {
        calls.append(.logIn(email: email, password: password))
        if holdsAuthentication { await hold() }
        return try authResult.get()
    }

    func pendingEmail() async -> String? {
        calls.append(.pendingEmail)
        return email
    }

    func verify(code: VerificationCode) async throws(AuthError) {
        calls.append(.verify(code: code))
        if holdsAuthentication { await hold() }
        try verifyResult.get()
    }

    func resendVerification() async throws(AuthError) {
        calls.append(.resendVerification)
        try resendResult.get()
    }

    func rememberResetEmail(_ email: String) async {
        calls.append(.rememberResetEmail(email))
    }

    func resetEmailPrefill() async -> String? {
        calls.append(.resetEmailPrefill)
        return prefill
    }

    func requestPasswordReset(email: Email) async throws(AuthError) {
        calls.append(.requestPasswordReset(email: email))
        try requestResetResult.get()
    }

    func pendingResetEmail() async -> String? {
        calls.append(.pendingResetEmail)
        return resetEmail
    }

    func resetPassword(code: VerificationCode, newPassword: Password) async throws(AuthError) {
        calls.append(.resetPassword(code: code, newPassword: newPassword))
        try resetPasswordResult.get()
    }

    func dropPasswordReset() async {
        calls.append(.dropPasswordReset)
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
