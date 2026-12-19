import Foundation
import Observation
import SwiftRouting

@MainActor
@Observable
final class ResetPasswordViewModel {
    /// Seconds before the code can be requested again (D11). Client-only: the API does not check it.
    static let resendCooldown = 60

    /// The six digits typed, pasted or autofilled; anything else is dropped as it arrives.
    var code = "" {
        didSet { codeDidChange(from: oldValue) }
    }
    var newPassword = "" {
        didSet { passwordDidChange(from: oldValue) }
    }
    private(set) var email = ""
    /// Wrong or expired code, shown under the boxes.
    private(set) var codeError: AuthError?
    private(set) var passwordError: CredentialsError?
    /// Everything else (too many attempts, network), shown in the banner above Reset password.
    private(set) var error: AuthError?
    /// A link was not used while this screen was shown: the notice tells the user to open it where the code was asked (D31).
    private(set) var linkNotice = false
    private(set) var isSending = false
    private(set) var isResending = false
    /// 0 when the code can be requested again.
    private(set) var resendSecondsRemaining = 0

    /// Needs exactly six digits and a password of 8 to 128 characters; never submits by itself (D11).
    var canSubmit: Bool { !isSending && VerificationCode(code) != nil && Password(new: newPassword) != nil }
    var canResend: Bool { !isCoolingDown && !isResending && !isSending }
    /// Flips twice per countdown, at its start and at its end: the two moments VoiceOver is told about.
    var isCoolingDown: Bool { resendSecondsRemaining > 0 }

    @ObservationIgnored private var countdown: Task<Void, Never>?
    @ObservationIgnored private var hasLoaded = false
    @ObservationIgnored private var incomingLinks: Task<Void, Never>?
    @ObservationIgnored private var isPasswordEdited = false

    @ObservationIgnored private let repository: any AuthRepository
    @ObservationIgnored private let clock: any Clock<Duration>
    @ObservationIgnored private let router: any RouterModel

    init(repository: any AuthRepository, clock: any Clock<Duration>, router: any RouterModel) {
        self.repository = repository
        self.clock = clock
        self.router = router
    }

    /// Reads the email the code went to and starts the first cooldown: the code was just requested.
    /// Without a pending reset (the app was relaunched) there is nothing to finish: back to Log in (D12).
    func load() async {
        guard !hasLoaded else { return }
        hasLoaded = true
        guard let pendingEmail = await repository.pendingResetEmail() else {
            router.popToRoot()
            return
        }
        email = pendingEmail
        // Subscribed before `load()` returns, so a link opened right after is not missed.
        observeIncomingLinks(await repository.incomingLinks())
        startCountdown()
    }

    func submit() async {
        guard canSubmit, let code = VerificationCode(code), let password = Password(new: newPassword) else { return }
        error = nil
        codeError = nil
        isSending = true
        defer { isSending = false }
        do {
            // The saved session changes the session state, which swaps the root (D59).
            // Without one (a user with two-factor, D10) Log in follows, with the notice the repository kept.
            if try await repository.resetPassword(code: code, newPassword: password) == .passwordChanged {
                router.popToRoot()
            }
        } catch {
            show(error)
        }
    }

    /// Requests a new code for the same email; the repository replaces the token (D16).
    func resend() async {
        guard canResend, let email = Email(email) else { return }
        error = nil
        codeError = nil
        isResending = true
        defer { isResending = false }
        do {
            try await repository.requestPasswordReset(email: email)
            startCountdown()
        } catch {
            show(error)
        }
    }

    /// An edited password shows its error once the user leaves the field.
    func passwordDidLoseFocus() {
        guard isPasswordEdited else { return }
        passwordError = passwordValidationError
    }

    /// Drops the pending reset; Log in sits at the bottom of the stack (D12).
    func showLogIn() async {
        await repository.dropPasswordReset()
        router.popToRoot()
    }
}

private extension ResetPasswordViewModel {
    /// Follows the links that matched the pending flow: the code of the link replaces the field, and verifying stays the user's tap (D8, D10).
    func observeIncomingLinks(_ links: AsyncStream<LinkEvent<AuthLink>>) {
        incomingLinks?.cancel()
        incomingLinks = Task { [weak self] in
            for await event in links {
                guard let self else { return }
                switch event {
                case .link(.resetPassword(let incoming)):
                    code = incoming.rawValue
                    linkNotice = false
                    await repository.discardLink()
                case .unused: linkNotice = true
                default: break
                }
            }
        }
    }

    var passwordValidationError: CredentialsError? {
        Password(new: newPassword) == nil ? .invalidPassword : nil
    }

    func codeDidChange(from oldValue: String) {
        // A shown code error goes as soon as the code is edited.
        if code != oldValue { codeError = nil }
        let sanitized = VerificationCode.sanitized(code)
        if sanitized != code { code = sanitized }
    }

    func passwordDidChange(from oldValue: String) {
        guard newPassword != oldValue else { return }
        isPasswordEdited = true
        // A shown error goes as soon as the value is valid; it is never added while typing.
        if passwordError != nil, passwordValidationError == nil { passwordError = nil }
    }

    func show(_ error: AuthError) {
        switch error {
        case .incorrectCode, .codeExpired: codeError = error
        // No pending reset left: nothing to retry, back to Log in without a message.
        case .signedOut: router.popToRoot()
        default: self.error = error
        }
    }

    func startCountdown() {
        countdown?.cancel()
        resendSecondsRemaining = Self.resendCooldown
        countdown = Task { [weak self, clock] in
            for remaining in stride(from: Self.resendCooldown - 1, through: 0, by: -1) {
                do {
                    try await clock.sleep(for: .seconds(1))
                } catch {
                    return
                }
                guard let self else { return }
                resendSecondsRemaining = remaining
            }
        }
    }
}
