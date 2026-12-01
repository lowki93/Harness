import Foundation
import Observation
import SwiftRouting

/// What the log-in screen reports; the text comes from `AuthErrorFormatter` (D52).
enum LogInError: Equatable {
    case missingInput, incorrectCredentials, tooManyAttempts, unexpected
    /// The session ended by itself (D58), not a failure of this screen.
    case sessionExpired

    init(_ error: AuthError) {
        switch error {
        case .invalidCredentials: self = .incorrectCredentials
        case .tooManyAttempts: self = .tooManyAttempts
        case .invalidInput: self = .missingInput
        default: self = .unexpected
        }
    }
}

@MainActor
@Observable
final class LogInViewModel {
    var email = ""
    var password = ""
    private(set) var error: LogInError?
    private(set) var isSending = false

    var canSubmit: Bool { !isSending }

    @ObservationIgnored private let authRepository: any AuthRepository
    @ObservationIgnored private let userRepository: any UserRepository
    @ObservationIgnored private let router: any RouterModel

    init(authRepository: any AuthRepository, userRepository: any UserRepository, router: any RouterModel) {
        self.authRepository = authRepository
        self.userRepository = userRepository
        self.router = router
    }

    /// Shows why the session ended, once, when the screen appears.
    func load() async {
        if await userRepository.consumeSignOutReason() == .sessionExpired {
            error = .sessionExpired
        }
    }

    func submit() async {
        guard canSubmit else { return }
        // Log in only checks that something was typed; the sign-up password rule must not leak here (D32, D51).
        guard !email.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, !password.isEmpty else {
            error = .missingInput
            return
        }
        // No account can have a malformed email, so answer like the API would, without a request.
        guard let email = Email(email) else {
            error = .incorrectCredentials
            return
        }
        error = nil
        isSending = true
        defer { isSending = false }
        do {
            // The saved session changes the session state, which swaps the root (D59).
            try await authRepository.logIn(email: email, password: password)
        } catch {
            self.error = LogInError(error)
        }
    }

    func showSignUp() {
        router.push(AuthRoute.signUp)
    }
}
