import Foundation
import Observation
import SwiftRouting

/// The step after the password for a user with two-factor: the passkey in a browser sheet, or a code sent by email (D14, D26).
/// The step lives in `AuthRepository`, in memory only; nothing here keeps or prints the token or a code.
@MainActor
@Observable
final class SecondFactorViewModel {
    enum Step: Equatable {
        /// "Use passkey" or "Send a code by email".
        case choice
        /// The emailed code is typed here.
        case emailCode
    }

    private(set) var step = Step.choice
    /// The six digits typed, pasted or autofilled; anything else is dropped as it arrives.
    var code = "" {
        didSet { codeDidChange(from: oldValue) }
    }
    /// Wrong code, shown under the boxes.
    private(set) var codeError: AuthError?
    /// Everything else (passkey cancelled or refused, too many attempts, network), shown in the banner.
    private(set) var error: AuthError?
    /// A passkey or email request is running.
    private(set) var isWorking = false

    /// Verify never submits by itself: it needs a tap, with exactly six digits.
    var canVerify: Bool { !isWorking && VerificationCode(code) != nil }

    @ObservationIgnored private let repository: any AuthRepository
    @ObservationIgnored private let browserSession: any PasskeyBrowserSession
    @ObservationIgnored private let router: any RouterModel

    init(repository: any AuthRepository, browserSession: any PasskeyBrowserSession, router: any RouterModel) {
        self.repository = repository
        self.browserSession = browserSession
        self.router = router
    }

    /// Without a pending step (the app was relaunched) there is nothing to finish: back to Log in.
    func load() async {
        guard await repository.hasPendingSecondFactor() else {
            router.popToRoot()
            return
        }
    }

    /// Opens the web passkey page in the browser sheet, then exchanges the code it hands back for a session.
    /// A cancelled or failed sheet keeps the step (AC8). The saved session swaps the root.
    func usePasskey() async {
        guard !isWorking else { return }
        error = nil
        isWorking = true
        defer { isWorking = false }
        guard let url = await repository.passkeyURL() else {
            router.popToRoot()
            return
        }
        do {
            let handoffCode = try await authenticate(at: url)
            try await repository.completePasskey(handoffCode: handoffCode)
        } catch {
            show(error)
        }
    }

    /// Emails the code, then shows the field for it.
    func showEmailCode() async {
        guard !isWorking else { return }
        error = nil
        isWorking = true
        defer { isWorking = false }
        do {
            try await repository.sendSecondFactorEmailCode()
            step = .emailCode
        } catch {
            show(error)
        }
    }

    func resend() async {
        guard !isWorking else { return }
        error = nil
        codeError = nil
        isWorking = true
        defer { isWorking = false }
        do {
            try await repository.sendSecondFactorEmailCode()
        } catch {
            show(error)
        }
    }

    func verify() async {
        guard canVerify, let code = VerificationCode(code) else { return }
        error = nil
        codeError = nil
        isWorking = true
        defer { isWorking = false }
        do {
            // The saved session changes the session state, which swaps the root.
            try await repository.verifySecondFactorEmailCode(code)
        } catch {
            show(error)
        }
    }

    /// Back to the two choices, without ending the step.
    func showChoice() {
        step = .choice
        code = ""
        error = nil
        codeError = nil
    }

    /// Ends the step; Log in sits at the bottom of the stack.
    func showLogIn() async {
        await repository.dropSecondFactor()
        router.popToRoot()
    }
}

private extension SecondFactorViewModel {
    /// A cancelled or failed sheet reads like a refused passkey: the user can retry or switch to the email code (AC8).
    /// The web page answers an expired step itself and never tells the app, so the step is checked first: expired goes back to Log in (AC9).
    func authenticate(at url: URL) async throws(AuthError) -> String {
        do {
            return try await browserSession.authenticate(url: url)
        } catch {
            do {
                try await repository.checkSecondFactor()
            } catch .codeExpired {
                throw .codeExpired
            } catch {}
            throw .passkeyRejected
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
        case .incorrectCode: codeError = error
        // An expired step, or one that is gone: the password is asked again, Log in says why (AC9, AC10).
        case .codeExpired, .signedOut: router.popToRoot()
        default: self.error = error
        }
    }
}
