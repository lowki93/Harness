import Foundation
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
        // Log in only checks that something was typed; the sign-up length rule must not leak here (D32).
        guard let email = Email(email), let password = Password(existing: password) else {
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
            message = error.logInMessage
        }
    }

    func showSignUp() {
        router.push(AppRoute.signUp)
    }
}
