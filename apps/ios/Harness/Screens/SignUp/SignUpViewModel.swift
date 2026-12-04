import Foundation
import Observation
import SwiftRouting

@MainActor
@Observable
final class SignUpViewModel {
    enum Field: Hashable, CaseIterable { case email, password, confirmation }

    var email = "" {
        didSet { valueDidChange(.email, from: oldValue, to: email) }
    }
    var password = "" {
        didSet { valueDidChange(.password, from: oldValue, to: password) }
    }
    var confirmation = "" {
        didSet { valueDidChange(.confirmation, from: oldValue, to: confirmation) }
    }
    private(set) var emailError: CredentialsError?
    private(set) var passwordError: CredentialsError?
    private(set) var confirmationError: CredentialsError?
    private(set) var error: AuthError?
    private(set) var isSending = false

    var canSubmit: Bool { !isSending && Field.allCases.allSatisfy { validationError(for: $0) == nil } }

    @ObservationIgnored private var edited: Set<Field> = []

    @ObservationIgnored private let repository: any AuthRepository

    @ObservationIgnored private let router: any RouterModel

    init(repository: any AuthRepository, router: any RouterModel) {
        self.repository = repository
        self.router = router
    }

    /// An edited field shows its error once the user leaves it; leaving the password also refreshes an edited confirmation (D6).
    func fieldDidLoseFocus(_ field: Field) {
        if edited.contains(field) {
            setError(validationError(for: field), for: field)
        }
        if field == .password, edited.contains(.confirmation) {
            confirmationError = validationError(for: .confirmation)
        }
    }

    /// Back to Log in, which sits right below Sign up in the stack.
    func showLogIn() {
        router.pop()
    }

    func submit() async {
        guard !isSending else { return }
        edited.formUnion(Field.allCases)
        emailError = validationError(for: .email)
        passwordError = validationError(for: .password)
        confirmationError = validationError(for: .confirmation)
        error = nil
        let validEmail = Email(email)
        let validPassword = Password(new: password)
        guard let validEmail, let validPassword, confirmationError == nil else { return }

        isSending = true
        defer { isSending = false }
        do {
            // Sign up opens no session: the code screen takes over (D26).
            if case .verificationRequired = try await repository.signUp(email: validEmail, password: validPassword) {
                router.push(AuthRoute.checkEmail)
            }
        } catch {
            self.error = error
        }
    }
}

private extension SignUpViewModel {
    func valueDidChange(_ field: Field, from oldValue: String, to value: String) {
        guard value != oldValue else { return }
        edited.insert(field)
        // A shown error goes as soon as the value is valid; it is never added while typing.
        if error(for: field) != nil, validationError(for: field) == nil {
            setError(nil, for: field)
        }
    }

    func validationError(for field: Field) -> CredentialsError? {
        switch field {
        case .email: Email(email) == nil ? .invalidEmail : nil
        case .password: Password(new: password) == nil ? .invalidPassword : nil
        case .confirmation: password == confirmation ? nil : .passwordsDiffer
        }
    }

    func error(for field: Field) -> CredentialsError? {
        switch field {
        case .email: emailError
        case .password: passwordError
        case .confirmation: confirmationError
        }
    }

    func setError(_ error: CredentialsError?, for field: Field) {
        switch field {
        case .email: emailError = error
        case .password: passwordError = error
        case .confirmation: confirmationError = error
        }
    }
}
