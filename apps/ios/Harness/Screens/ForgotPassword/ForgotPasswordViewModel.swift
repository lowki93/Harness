import Foundation
import Observation
import SwiftRouting

@MainActor
@Observable
final class ForgotPasswordViewModel {
    /// Prefilled from Log in by `load()`; log-in rules: trimmed, case-insensitive, valid format (D10).
    var email = "" {
        didSet { emailDidChange(from: oldValue) }
    }
    private(set) var emailError: CredentialsError?
    /// Too many sends, network: shown in the banner above Send code.
    private(set) var error: AuthError?
    private(set) var isSending = false

    /// Send code needs a valid email and never sends by itself (D10).
    var canSubmit: Bool { !isSending && Email(email) != nil }

    @ObservationIgnored private var isEdited = false
    @ObservationIgnored private var hasLoaded = false

    @ObservationIgnored private let repository: any AuthRepository
    @ObservationIgnored private let router: any RouterModel

    init(repository: any AuthRepository, router: any RouterModel) {
        self.repository = repository
        self.router = router
    }

    /// Reads the email typed on Log in.
    func load() async {
        guard !hasLoaded else { return }
        hasLoaded = true
        if let prefill = await repository.resetEmailPrefill() {
            email = prefill
        }
    }

    /// Any accepted request moves on: the next screen never says whether the account exists (D6, D10).
    func submit() async {
        guard !isSending, let validEmail = Email(email) else { return }
        error = nil
        isSending = true
        defer { isSending = false }
        do {
            try await repository.requestPasswordReset(email: validEmail)
            router.push(AuthRoute.resetPassword)
        } catch {
            self.error = error
        }
    }

    /// An edited email shows its error once the user leaves the field.
    func fieldDidLoseFocus() {
        guard isEdited else { return }
        emailError = validationError
    }

    /// Log in sits at the bottom of the stack; nothing is sent.
    func showLogIn() async {
        await repository.dropPasswordReset()
        router.popToRoot()
    }
}

private extension ForgotPasswordViewModel {
    var validationError: CredentialsError? {
        Email(email) == nil ? .invalidEmail : nil
    }

    func emailDidChange(from oldValue: String) {
        guard email != oldValue else { return }
        isEdited = true
        // A shown error goes as soon as the value is valid; it is never added while typing.
        if emailError != nil, validationError == nil { emailError = nil }
    }
}
