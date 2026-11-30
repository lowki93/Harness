import Foundation
import Observation
import SwiftRouting

@MainActor
@Observable
final class SignUpViewModel {
    var email = ""
    var password = ""
    var confirmation = ""
    private(set) var emailError: String?
    private(set) var passwordError: String?
    private(set) var confirmationError: String?
    private(set) var message: String?
    private(set) var isSending = false

    var canSubmit: Bool { !isSending }

    @ObservationIgnored private let repository: any AuthRepository
    @ObservationIgnored private let router: any RouterModel

    init(repository: any AuthRepository, router: any RouterModel) {
        self.repository = repository
        self.router = router
    }

    func submit() async {
        guard canSubmit else { return }
        let email = email.trimmingCharacters(in: .whitespacesAndNewlines)
        emailError = Self.isValid(email: email) ? nil : AuthMessage.invalidEmail
        passwordError = (8...128).contains(password.count) ? nil : AuthMessage.invalidPassword
        confirmationError = password == confirmation ? nil : AuthMessage.passwordsDiffer
        message = nil
        guard emailError == nil, passwordError == nil, confirmationError == nil else { return }

        isSending = true
        defer { isSending = false }
        do {
            let user = try await repository.signUp(email: email, password: password)
            // Sign up is pushed on Log in and `update(root:)` keeps pushed screens, so pop first.
            router.popToRoot()
            router.update(root: AppRoute.signedIn(email: user.email, verifySession: false))
        } catch {
            message = Self.message(for: error)
        }
    }

    private static func isValid(email: String) -> Bool {
        email.wholeMatch(of: /[^\s@]+@[^\s@]+\.[^\s@]+/) != nil
    }

    private static func message(for error: AuthError) -> String {
        switch error {
        case .emailTaken: AuthMessage.emailTaken
        case .tooManyAttempts: AuthMessage.tooManyAttempts
        default: AuthMessage.unexpected
        }
    }
}
