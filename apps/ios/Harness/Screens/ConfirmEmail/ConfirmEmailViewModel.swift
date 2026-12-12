import Foundation
import Observation
import SwiftRouting

/// The code step of an email change. It mirrors Check your email of sign up, but confirms through `UserRepository`:
/// the session stays and the stored email changes (D26, D27).
@MainActor
@Observable
final class ConfirmEmailViewModel {
    /// Seconds before the code can be sent again (D13). Client-only: the API only caps sends per hour.
    static let resendCooldown = 60

    /// The six digits typed, pasted or autofilled; anything else is dropped as it arrives.
    var code = "" {
        didSet { codeDidChange(from: oldValue) }
    }
    private(set) var email = ""
    /// Wrong or expired code, shown under the boxes.
    private(set) var codeError: AuthError?
    /// Everything else (email taken, too many attempts, network), shown in the banner above Verify.
    private(set) var error: AuthError?
    /// A link was not used while this screen was shown: the notice tells the user to open it where the code was asked (D31).
    private(set) var linkNotice = false
    private(set) var isSending = false
    private(set) var isResending = false
    /// 0 when the code can be sent again.
    private(set) var resendSecondsRemaining = 0

    /// Verify never submits by itself: it needs a tap, with exactly six digits (ADR-0020, D13).
    var canVerify: Bool { !isSending && VerificationCode(code) != nil }
    var canResend: Bool { !isCoolingDown && !isResending && !isSending }
    /// Flips twice per countdown, at its start and at its end: the two moments VoiceOver is told about (D15).
    var isCoolingDown: Bool { resendSecondsRemaining > 0 }

    @ObservationIgnored private var countdown: Task<Void, Never>?
    @ObservationIgnored private var hasLoaded = false
    @ObservationIgnored private var incomingLinks: Task<Void, Never>?

    @ObservationIgnored private let repository: any UserRepository
    @ObservationIgnored private let clock: any Clock<Duration>
    @ObservationIgnored private let router: any RouterModel

    init(repository: any UserRepository, clock: any Clock<Duration>, router: any RouterModel) {
        self.repository = repository
        self.clock = clock
        self.router = router
    }

    /// Reads the email the code went to and starts the first cooldown: the code was just sent.
    func load() async {
        guard !hasLoaded else { return }
        hasLoaded = true
        guard let pendingEmail = await repository.pendingEmailChange() else {
            router.popToRoot()
            return
        }
        email = pendingEmail
        // Subscribed before `load()` returns, so a link opened right after is not missed.
        observeIncomingLinks(await repository.incomingLinks())
        startCountdown()
    }

    func verify() async {
        guard canVerify, let code = VerificationCode(code) else { return }
        error = nil
        codeError = nil
        isSending = true
        defer { isSending = false }
        do {
            try await repository.confirmEmailChange(code: code)
            // The signed-in screen reads the new email from the session state and the "Email changed" status.
            router.popToRoot()
        } catch {
            show(error)
        }
    }

    func resend() async {
        guard canResend else { return }
        error = nil
        codeError = nil
        isResending = true
        defer { isResending = false }
        do {
            try await repository.resendEmailChange()
            startCountdown()
        } catch {
            show(error)
        }
    }

    /// Leaving the code screen cancels the change on this device; the old email keeps working (D18).
    func leave() async {
        await repository.cancelEmailChange()
    }
}

private extension ConfirmEmailViewModel {
    /// Follows the links that matched the pending flow: the code of the link replaces the field, and verifying stays the user's tap (D8, D10).
    func observeIncomingLinks(_ links: AsyncStream<LinkEvent<AppLink>>) {
        incomingLinks?.cancel()
        incomingLinks = Task { [weak self] in
            for await event in links {
                guard let self else { return }
                switch event {
                case .link(.confirmEmail(let incoming)):
                    code = incoming.rawValue
                    linkNotice = false
                    await repository.discardLink()
                case .unused: linkNotice = true
                default: break
                }
            }
        }
    }

    func codeDidChange(from oldValue: String) {
        // A shown code error goes as soon as the code is edited.
        if code != oldValue { codeError = nil }
        let sanitized = VerificationCode.sanitized(code)
        if sanitized != code { code = sanitized }
    }

    func show(_ error: AuthError) {
        switch error {
        case .incorrectCode, .codeExpired: codeError = error
        // The repository ended the session: the session state swaps the root, nothing to show here.
        case .sessionExpired, .signedOut: break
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
