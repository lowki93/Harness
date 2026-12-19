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
        case hasPendingSecondFactor
        case passkeyURL
        case sendSecondFactorEmailCode
        case verifySecondFactorEmailCode(code: VerificationCode)
        case checkSecondFactor
        case completePasskey(handoffCode: String)
        case dropSecondFactor
        case consumeLogInNotice
        case open(AuthLink)
        case incomingLinks
        case discardLink
        case reportUnusedLink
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
    private let resetPasswordResult: Result<AuthOutcome, AuthError>
    private let secondFactorPending: Bool
    private let url: URL?
    private let sendEmailCodeResult: Result<Void, AuthError>
    private let secondFactorResult: Result<Void, AuthError>
    private let checkResult: Result<Void, AuthError>
    private let logInNotice: SignOutReason?
    private let resetEmail: String?
    private let prefill: String?
    private let holdsAuthentication: Bool
    private let holdsLogOut: Bool
    private let links: AsyncStream<LinkEvent<AuthLink>>
    private let linksContinuation: AsyncStream<LinkEvent<AuthLink>>.Continuation
    private var heldContinuation: CheckedContinuation<Void, Never>?

    init(
        authResult: Result<AuthOutcome, AuthError> = .success(.signedIn),
        verifyResult: Result<Void, AuthError> = .success(()),
        resendResult: Result<Void, AuthError> = .success(()),
        pendingEmail: String? = "ada@example.com",
        requestResetResult: Result<Void, AuthError> = .success(()),
        resetPasswordResult: Result<AuthOutcome, AuthError> = .success(.signedIn),
        hasPendingSecondFactor: Bool = true,
        passkeyURL: URL? = URL(string: "https://web.example.com/second-factor/mobile#token=sf_abc123"),
        sendEmailCodeResult: Result<Void, AuthError> = .success(()),
        secondFactorResult: Result<Void, AuthError> = .success(()),
        checkResult: Result<Void, AuthError> = .success(()),
        logInNotice: SignOutReason? = nil,
        pendingResetEmail: String? = "ada@example.com",
        resetEmailPrefill: String? = nil,
        holdsAuthentication: Bool = false,
        holdsLogOut: Bool = false
    ) {
        (links, linksContinuation) = AsyncStream.makeStream()
        (heldCallStarted, startedContinuation) = AsyncStream.makeStream()
        self.authResult = authResult
        self.verifyResult = verifyResult
        self.resendResult = resendResult
        email = pendingEmail
        self.requestResetResult = requestResetResult
        self.resetPasswordResult = resetPasswordResult
        secondFactorPending = hasPendingSecondFactor
        url = passkeyURL
        self.sendEmailCodeResult = sendEmailCodeResult
        self.secondFactorResult = secondFactorResult
        self.checkResult = checkResult
        self.logInNotice = logInNotice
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

    @discardableResult
    func resetPassword(code: VerificationCode, newPassword: Password) async throws(AuthError) -> AuthOutcome {
        calls.append(.resetPassword(code: code, newPassword: newPassword))
        return try resetPasswordResult.get()
    }

    func hasPendingSecondFactor() async -> Bool {
        calls.append(.hasPendingSecondFactor)
        return secondFactorPending
    }

    func passkeyURL() async -> URL? {
        calls.append(.passkeyURL)
        return url
    }

    func sendSecondFactorEmailCode() async throws(AuthError) {
        calls.append(.sendSecondFactorEmailCode)
        try sendEmailCodeResult.get()
    }

    func verifySecondFactorEmailCode(_ code: VerificationCode) async throws(AuthError) {
        calls.append(.verifySecondFactorEmailCode(code: code))
        if holdsAuthentication { await hold() }
        try secondFactorResult.get()
    }

    func checkSecondFactor() async throws(AuthError) {
        calls.append(.checkSecondFactor)
        try checkResult.get()
    }

    func completePasskey(handoffCode: String) async throws(AuthError) {
        calls.append(.completePasskey(handoffCode: handoffCode))
        if holdsAuthentication { await hold() }
        try secondFactorResult.get()
    }

    func dropSecondFactor() async {
        calls.append(.dropSecondFactor)
    }

    func consumeLogInNotice() async -> SignOutReason? {
        calls.append(.consumeLogInNotice)
        return logInNotice
    }

    func dropPasswordReset() async {
        calls.append(.dropPasswordReset)
    }

    func open(_ link: AuthLink) async {
        calls.append(.open(link))
    }

    /// A stream made at init: a link emitted before the subscriber starts waits in it, like the repository's kept link.
    func incomingLinks() async -> AsyncStream<LinkEvent<AuthLink>> {
        calls.append(.incomingLinks)
        return links
    }

    func discardLink() async {
        calls.append(.discardLink)
    }

    func reportUnusedLink() async {
        calls.append(.reportUnusedLink)
    }

    /// Publishes a matched link to the one subscriber.
    func emitLink(_ link: AuthLink) {
        linksContinuation.yield(.link(link))
    }

    func emit(_ event: LinkEvent<AuthLink>) {
        linksContinuation.yield(event)
    }

    /// Ends the published stream, so a subscriber's loop returns once it has applied every link.
    func finishLinks() {
        linksContinuation.finish()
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
