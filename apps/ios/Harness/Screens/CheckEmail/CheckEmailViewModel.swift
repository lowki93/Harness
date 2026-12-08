import Foundation
import Observation
import SwiftRouting

@MainActor
@Observable
final class CheckEmailViewModel {
    /// Seconds before the code can be sent again (D18). Client-only: the API does not check it (D21).
    static let resendCooldown = 60

    /// The six digits typed, pasted or autofilled; anything else is dropped as it arrives.
    var code = "" {
        didSet { codeDidChange(from: oldValue) }
    }
    private(set) var email = ""
    /// Wrong or expired code, shown under the boxes.
    private(set) var codeError: AuthError?
    /// Everything else (too many attempts, network), shown in the banner above Verify.
    private(set) var error: AuthError?
    /// A link was not used while this screen was shown: the notice tells the user to open it where the code was asked (D31).
    private(set) var linkNotice = false
    private(set) var isSending = false
    private(set) var isResending = false
    /// 0 when the code can be sent again.
    private(set) var resendSecondsRemaining = 0

    /// Verify never submits by itself: it needs a tap, with exactly six digits (ADR-0020, D18).
    var canVerify: Bool { !isSending && VerificationCode(code) != nil }
    var canResend: Bool { !isCoolingDown && !isResending && !isSending }
    /// Flips twice per countdown, at its start and at its end: the two moments VoiceOver is told about (D15).
    var isCoolingDown: Bool { resendSecondsRemaining > 0 }

    @ObservationIgnored private var countdown: Task<Void, Never>?
    @ObservationIgnored private var hasLoaded = false
    @ObservationIgnored private var incomingLinks: Task<Void, Never>?

    @ObservationIgnored private let repository: any AuthRepository
    @ObservationIgnored private let clock: any Clock<Duration>
    @ObservationIgnored private let router: any RouterModel

    init(repository: any AuthRepository, clock: any Clock<Duration>, router: any RouterModel) {
        self.repository = repository
        self.clock = clock
        self.router = router
    }

    /// Reads the email the code went to and starts the first cooldown: the code was just sent.
    func load() async {
        guard !hasLoaded else { return }
        hasLoaded = true
        guard let pendingEmail = await repository.pendingEmail() else {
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
            // The saved session changes the session state, which swaps the root (D59).
            try await repository.verify(code: code)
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
            try await repository.resendVerification()
            startCountdown()
        } catch {
            show(error)
        }
    }

    /// Log in sits at the bottom of the stack, whichever way this screen was reached; nothing is sent (D18).
    func showLogIn() {
        router.popToRoot()
    }
}

private extension CheckEmailViewModel {
    /// Follows the links that matched the pending flow: the code of the link replaces the field, and verifying stays the user's tap (D8, D10).
    func observeIncomingLinks(_ links: AsyncStream<LinkEvent<AuthLink>>) {
        incomingLinks?.cancel()
        incomingLinks = Task { [weak self] in
            for await event in links {
                guard let self else { return }
                switch event {
                case .link(.verifyEmail(let incoming)):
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
        // A stale token: nothing to retry, back to Log in without a message (D25).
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
