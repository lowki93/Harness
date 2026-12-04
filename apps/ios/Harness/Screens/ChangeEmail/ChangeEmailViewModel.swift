import Foundation
import Observation
import SwiftRouting

@MainActor
@Observable
final class ChangeEmailViewModel {
    enum Field: Hashable, CaseIterable { case email, password }

    var email = "" {
        didSet { valueDidChange(.email, from: oldValue, to: email) }
    }
    var password = "" {
        didSet { valueDidChange(.password, from: oldValue, to: password) }
    }
    /// The typed email is not a valid address, found on the device (ADR-0020).
    private(set) var emailError: CredentialsError?
    /// The server refused the email: it is the current one, or a verified account holds it. Shown under the email field.
    private(set) var emailRequestError: AuthError?
    /// The server refused the current password, shown under that field.
    private(set) var passwordError: AuthError?
    /// Everything else (too many attempts, network), shown in the banner above the button.
    private(set) var error: AuthError?
    private(set) var isSubmitting = false

    var canSubmit: Bool { !isSubmitting && Email(email) != nil && !password.isEmpty }

    @ObservationIgnored private var edited: Set<Field> = []

    @ObservationIgnored private let repository: any UserRepository
    @ObservationIgnored private let router: any RouterModel

    init(repository: any UserRepository, router: any RouterModel) {
        self.repository = repository
        self.router = router
    }

    /// An edited email shows its error once the user leaves it (ADR-0020).
    func fieldDidLoseFocus(_ field: Field) {
        if field == .email, edited.contains(.email) {
            emailError = validationError
        }
    }

    func cancel() {
        router.pop()
    }

    func submit() async {
        guard !isSubmitting else { return }
        edited.insert(.email)
        emailError = validationError
        error = nil
        guard let validEmail = Email(email), !password.isEmpty else { return }

        isSubmitting = true
        defer { isSubmitting = false }
        do {
            try await repository.requestEmailChange(newEmail: validEmail, currentPassword: password)
            router.push(AppRoute.confirmEmail)
        } catch {
            show(error)
        }
    }
}

private extension ChangeEmailViewModel {
    var validationError: CredentialsError? {
        Email(email) == nil ? .invalidEmail : nil
    }

    func show(_ error: AuthError) {
        switch error {
        case .emailUnchanged, .emailTaken: emailRequestError = error
        case .incorrectPassword: passwordError = error
        // The repository ended the session: the session state swaps the root, nothing to show here.
        case .sessionExpired, .signedOut: break
        default: self.error = error
        }
    }

    func valueDidChange(_ field: Field, from oldValue: String, to value: String) {
        guard value != oldValue else { return }
        switch field {
        case .email:
            edited.insert(.email)
            emailRequestError = nil
            // A shown error goes as soon as the value is valid; it is never added while typing.
            if emailError != nil, validationError == nil { emailError = nil }
        case .password:
            passwordError = nil
        }
    }
}
