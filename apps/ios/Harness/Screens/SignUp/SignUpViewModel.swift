import Foundation
import Observation
import SwiftRouting

@MainActor
@Observable
final class SignUpViewModel {
    var email = ""
    var password = ""
    var confirmation = ""
    private(set) var emailError: CredentialsError?
    private(set) var passwordError: CredentialsError?
    private(set) var confirmationError: CredentialsError?
    private(set) var error: AuthError?
    private(set) var isSending = false

    var canSubmit: Bool { !isSending }

    @ObservationIgnored private let repository: any AuthRepository

    @ObservationIgnored private let router: any RouterModel

    init(repository: any AuthRepository, router: any RouterModel) {
        self.repository = repository
        self.router = router
    }

    /// Back to Log in, which sits right below Sign up in the stack.
    func showLogIn() {
        router.pop()
    }

    func submit() async {
        guard canSubmit else { return }
        let validEmail = Email(email)
        let validPassword = Password(new: password)
        emailError = validEmail == nil ? .invalidEmail : nil
        passwordError = validPassword == nil ? .invalidPassword : nil
        confirmationError = password == confirmation ? nil : .passwordsDiffer
        error = nil
        guard let validEmail, let validPassword, confirmationError == nil else { return }

        isSending = true
        defer { isSending = false }
        do {
            // The saved session changes the session state, which swaps the root (D59).
            try await repository.signUp(email: validEmail, password: validPassword)
        } catch {
            self.error = error
        }
    }
}
