import Observation
import SwiftRouting

@MainActor
@Observable
final class LogInViewModel {
    var email = ""
    var password = ""
    private(set) var message: String?
    private(set) var isSending = false

    var canSubmit: Bool { !isSending }

    @ObservationIgnored private let repository: any AuthRepository
    @ObservationIgnored private let router: any RouterModel

    init(repository: any AuthRepository, router: any RouterModel, notice: String?) {
        self.repository = repository
        self.router = router
        self.message = notice
    }

    func submit() async {
        guard canSubmit else { return }
        let email = email.trimmingCharacters(in: .whitespacesAndNewlines)
        // Log in only checks that something was typed; the sign-up length rule must not leak here (D32).
        guard !email.isEmpty, !password.isEmpty else {
            message = AuthMessage.missingLogInInput
            return
        }
        message = nil
        isSending = true
        defer { isSending = false }
        do {
            let user = try await repository.logIn(email: email, password: password)
            router.update(root: AppRoute.signedIn(email: user.email, verifySession: false))
        } catch {
            message = Self.message(for: error)
        }
    }

    func showSignUp() {
        router.push(AppRoute.signUp)
    }

    private static func message(for error: AuthError) -> String {
        switch error {
        case .invalidCredentials: AuthMessage.incorrectCredentials
        case .tooManyAttempts: AuthMessage.tooManyAttempts
        case .invalidInput: AuthMessage.missingLogInInput
        default: AuthMessage.unexpected
        }
    }
}
