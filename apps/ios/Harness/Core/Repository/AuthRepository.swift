import Foundation

/// The auth actions. Log in and verify save the session; sign up never does, it asks for a code first (D12, D26).
/// The signed-in user is read from `UserRepository`.
protocol AuthRepository: Sendable {
    /// `.verificationRequired` keeps the pending verification in memory; no session is saved.
    @discardableResult
    func signUp(email: Email, password: Password) async throws(AuthError) -> AuthOutcome
    /// `.signedIn` saved the session; `.verificationRequired` keeps the pending verification in memory;
    /// `.secondFactorRequired` keeps the pending second factor in memory, with no session (D14).
    @discardableResult
    func logIn(email: Email, password: String) async throws(AuthError) -> AuthOutcome
    /// Always clears the local session, even when the API call fails.
    func logOut() async
    /// The email the pending code was sent to; nil when there is none (never signed up, or the app was relaunched).
    func pendingEmail() async -> String?
    /// Saves the session on the right code, so the root swaps to signed in.
    /// `.signedOut` when there is no pending verification or its token is stale: the pending verification is dropped (D25).
    func verify(code: VerificationCode) async throws(AuthError)
    /// Same `.signedOut` rule as `verify`.
    func resendVerification() async throws(AuthError)
    /// Hands the email typed on Log in to the next screen, since routes carry no data (D20).
    func rememberResetEmail(_ email: String) async
    /// The email to prefill "Reset your password" with; nil when none was handed over.
    func resetEmailPrefill() async -> String?
    /// Always succeeds for a valid email the API accepts (D16): keeps the pending reset in memory, replacing an earlier one (resend).
    func requestPasswordReset(email: Email) async throws(AuthError)
    /// The email the pending reset was requested for; nil when there is none (never requested, dropped, or the app was relaunched, D12).
    func pendingResetEmail() async -> String?
    /// `.signedIn` saved the session, so the root swaps to signed in. `.passwordChanged` (a user with two-factor, D10) saved nothing:
    /// the pending reset is dropped and Log in shows `consumeLogInNotice()`. `.signedOut` when there is no pending reset.
    /// A failure keeps the pending reset, so the code can be retyped.
    @discardableResult
    func resetPassword(code: VerificationCode, newPassword: Password) async throws(AuthError) -> AuthOutcome
    /// "Back to log in": forgets the pending reset and the prefill.
    func dropPasswordReset() async

    /// Whether a log in is waiting for its second factor; false after a relaunch or once the step ended.
    func hasPendingSecondFactor() async -> Bool
    /// The web page that runs the passkey (`/second-factor/mobile#token=…`); nil without a pending second factor.
    /// The token is in the fragment, so it never reaches a server log or a referrer.
    func passkeyURL() async -> URL?
    /// Emails a code to the user of the pending step. `.signedOut` without one.
    func sendSecondFactorEmailCode() async throws(AuthError)
    /// Saves the session on the right code. A wrong code keeps the step. An expired step or too many wrong codes
    /// (`.codeExpired`) end it, and Log in shows a notice.
    func verifySecondFactorEmailCode(_ code: VerificationCode) async throws(AuthError)
    /// After a cancelled or failed passkey sheet: whether the step is still alive. `.codeExpired` ends it like the other calls
    /// (the step is dropped, Log in shows a notice); any other failure keeps it. `.signedOut` without a step.
    func checkSecondFactor() async throws(AuthError)
    /// Exchanges the code of the passkey callback, with the held token, for a session and saves it.
    /// Same `.codeExpired` and `.signedOut` rules as the email code.
    func completePasskey(handoffCode: String) async throws(AuthError)
    /// "Back to log in": forgets the pending second factor, with no notice.
    func dropSecondFactor() async
    /// Why Log in was reached without a signed-out event (a reset without session, an ended second-factor step), once.
    func consumeLogInNotice() async -> SignOutReason?

    /// Keeps the link, replacing an earlier one, until a screen has read it (D32). Whether a flow is pending is checked by the readers.
    func open(_ link: AuthLink) async
    /// The kept link first, if any, then each new one; the log in view model routes it, the code screens fill their code from it
    /// and never verify.
    func incomingLinks() async -> AsyncStream<LinkEvent<AuthLink>>
    /// The kept link has been read: nothing is replayed to the next listener.
    func discardLink() async
    /// Tells the code screens listening that a link was not used, so the one shown takes the notice (D31).
    func reportUnusedLink() async
}

final class DefaultAuthRepository: AuthRepository {
    private let networkService: any AuthNetworkService
    private let storage: any SessionStorage
    private let pending = PendingVerificationStore()
    private let passwordReset = PendingPasswordResetStore()
    private let secondFactor = PendingSecondFactorStore()
    private let webBaseURL: URL
    private let links = LinkSlot<LinkEvent<AuthLink>>()
    private let notices = LogInNoticeStore()

    init(networkService: any AuthNetworkService, storage: any SessionStorage, webBaseURL: URL = APIEnvironment.staging.webURL) {
        self.networkService = networkService
        self.storage = storage
        self.webBaseURL = webBaseURL
    }

    @discardableResult
    func signUp(email: Email, password: Password) async throws(AuthError) -> AuthOutcome {
        let verification = try await networkService.signUp(email: email, password: password)
        await pending.set(verification)
        // A new flow starts: a code kept from an earlier link must not prefill its code screen.
        await links.discard()
        return .verificationRequired(email: verification.email)
    }

    @discardableResult
    func logIn(email: Email, password: String) async throws(AuthError) -> AuthOutcome {
        let startedAt = await storage.generation()
        let result = try await networkService.logIn(email: email, password: password)
        switch result {
        case .session(let session):
            try await save(session, ifGenerationIs: startedAt)
            await pending.set(nil)
            return .signedIn
        case .verificationRequired(let verification):
            await pending.set(verification)
            await links.discard()
            return .verificationRequired(email: verification.email)
        case .secondFactorRequired(let step):
            await secondFactor.set(step)
            await pending.set(nil)
            await links.discard()
            return .secondFactorRequired
        }
    }

    func logOut() async {
        // The client adds the token, so the API is called before the local session goes (D48).
        // Whatever the outcome, even an unreadable store, the local session is cleared.
        if (try? await storage.load()) != nil {
            try? await networkService.logOut()
        }
        await storage.clear()
    }

    func pendingEmail() async -> String? {
        await pending.current?.email
    }

    func verify(code: VerificationCode) async throws(AuthError) {
        let verification = try await requirePending()
        let startedAt = await storage.generation()
        do {
            let session = try await networkService.verify(token: verification.token, code: code)
            try await save(session, ifGenerationIs: startedAt)
            await pending.set(nil)
        } catch {
            await dropPendingIfStale(error)
            throw error
        }
    }

    func resendVerification() async throws(AuthError) {
        let verification = try await requirePending()
        do {
            try await networkService.resendVerification(token: verification.token)
        } catch {
            await dropPendingIfStale(error)
            throw error
        }
    }

    func rememberResetEmail(_ email: String) async {
        await passwordReset.setPrefill(email)
    }

    func resetEmailPrefill() async -> String? {
        await passwordReset.prefill
    }

    func requestPasswordReset(email: Email) async throws(AuthError) {
        let token = try await networkService.requestPasswordReset(email: email)
        await passwordReset.set(PendingPasswordReset(email: email.rawValue, token: token))
        await links.discard()
    }

    func pendingResetEmail() async -> String? {
        await passwordReset.current?.email
    }

    @discardableResult
    func resetPassword(code: VerificationCode, newPassword: Password) async throws(AuthError) -> AuthOutcome {
        guard let reset = await passwordReset.current else { throw .signedOut }
        let startedAt = await storage.generation()
        let result = try await networkService.confirmPasswordReset(token: reset.token, code: code, newPassword: newPassword)
        switch result {
        case .session(let session):
            try await save(session, ifGenerationIs: startedAt)
            await passwordReset.clear()
            // The reset signs the user in and verifies them: a sign-up code still pending is void.
            await pending.set(nil)
            return .signedIn
        case .passwordChanged:
            await passwordReset.clear()
            await pending.set(nil)
            await notices.set(.passwordReset)
            return .passwordChanged
        }
    }

    func dropPasswordReset() async {
        await passwordReset.clear()
        await links.discard()
    }

    func hasPendingSecondFactor() async -> Bool {
        await secondFactor.current != nil
    }

    func passkeyURL() async -> URL? {
        guard let step = await secondFactor.current else { return nil }
        var components = URLComponents(url: webBaseURL.appending(path: "second-factor/mobile"), resolvingAgainstBaseURL: false)
        components?.fragment = "token=\(step.token)"
        return components?.url
    }

    func sendSecondFactorEmailCode() async throws(AuthError) {
        let step = try await requireSecondFactor()
        do {
            try await networkService.sendSecondFactorEmailCode(token: step.token)
        } catch {
            await endSecondFactorIfExpired(error)
            throw error
        }
    }

    func verifySecondFactorEmailCode(_ code: VerificationCode) async throws(AuthError) {
        let step = try await requireSecondFactor()
        let startedAt = await storage.generation()
        do {
            let session = try await networkService.verifySecondFactorEmailCode(token: step.token, code: code)
            try await finishSecondFactor(with: session, ifGenerationIs: startedAt)
        } catch {
            await endSecondFactorIfExpired(error)
            throw error
        }
    }

    func checkSecondFactor() async throws(AuthError) {
        let step = try await requireSecondFactor()
        do {
            try await networkService.checkSecondFactor(token: step.token)
        } catch {
            await endSecondFactorIfExpired(error)
            throw error
        }
    }

    func completePasskey(handoffCode: String) async throws(AuthError) {
        let step = try await requireSecondFactor()
        let startedAt = await storage.generation()
        do {
            let session = try await networkService.exchangeHandoff(token: step.token, handoffCode: handoffCode)
            try await finishSecondFactor(with: session, ifGenerationIs: startedAt)
        } catch {
            await endSecondFactorIfExpired(error)
            throw error
        }
    }

    func dropSecondFactor() async {
        await secondFactor.set(nil)
    }

    func consumeLogInNotice() async -> SignOutReason? {
        await notices.take()
    }

    func open(_ link: AuthLink) async {
        await links.keep(.link(link))
    }

    func incomingLinks() async -> AsyncStream<LinkEvent<AuthLink>> {
        await links.stream()
    }

    func discardLink() async {
        await links.discard()
    }

    func reportUnusedLink() async {
        await links.publish(.unused)
    }
}

private extension DefaultAuthRepository {
    /// The generation is read before the request, so a log out or another session saved while it is in flight makes its response stale:
    /// a stale response is dropped and never signs anyone in (D16).
    func save(_ session: Session, ifGenerationIs generation: Int) async throws(AuthError) {
        do {
            _ = try await storage.save(session, ifGenerationIs: generation)
        } catch {
            throw .unexpected
        }
    }

    func requireSecondFactor() async throws(AuthError) -> PendingSecondFactor {
        guard let step = await secondFactor.current else { throw .signedOut }
        return step
    }

    func finishSecondFactor(with session: Session, ifGenerationIs generation: Int) async throws(AuthError) {
        try await save(session, ifGenerationIs: generation)
        await secondFactor.set(nil)
    }

    /// `code_expired` is an expired step or too many wrong codes: nothing to retry, the password is asked again (AC9, AC10).
    func endSecondFactorIfExpired(_ error: AuthError) async {
        guard error == .codeExpired else { return }
        await secondFactor.set(nil)
        await notices.set(.secondFactorExpired)
    }

    func requirePending() async throws(AuthError) -> PendingVerification {
        guard let verification = await pending.current else { throw .signedOut }
        return verification
    }

    /// A `401` means the token was replaced by a later sign-up or log in, or the user is verified: nothing to retry (D25).
    func dropPendingIfStale(_ error: AuthError) async {
        if error == .signedOut { await pending.set(nil) }
    }
}

/// The pending verification, in memory only: nothing is written to disk, so a relaunch starts without it (D26).
private actor PendingVerificationStore {
    private(set) var current: PendingVerification?

    func set(_ verification: PendingVerification?) {
        current = verification
    }
}

/// The pending password reset and the email handed over by Log in, in memory only: a relaunch starts without them (D12, D20).
private actor PendingPasswordResetStore {
    private(set) var current: PendingPasswordReset?
    private(set) var prefill: String?

    func set(_ reset: PendingPasswordReset) {
        current = reset
    }

    func setPrefill(_ email: String) {
        prefill = email
    }

    func clear() {
        current = nil
        prefill = nil
    }
}

/// The pending second factor, in memory only: nothing is written to disk, so a relaunch starts without it (D26).
private actor PendingSecondFactorStore {
    private(set) var current: PendingSecondFactor?

    func set(_ step: PendingSecondFactor?) {
        current = step
    }
}

/// The notice Log in shows once, in memory only.
private actor LogInNoticeStore {
    private var notice: SignOutReason?

    func set(_ notice: SignOutReason) {
        self.notice = notice
    }

    func take() -> SignOutReason? {
        defer { notice = nil }
        return notice
    }
}
