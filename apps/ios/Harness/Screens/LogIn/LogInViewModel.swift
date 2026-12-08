import Foundation
import Observation
import SwiftRouting

@MainActor
@Observable
final class LogInViewModel {
    enum Field: Hashable, CaseIterable { case email, password }

    var email = "" {
        didSet { valueDidChange(.email, from: oldValue, to: email) }
    }
    var password = "" {
        didSet { valueDidChange(.password, from: oldValue, to: password) }
    }
    private(set) var error: AuthError?
    /// Why the app signed the user out, other than an expired session: shown in the same banner.
    private(set) var notice: SignOutReason?
    private(set) var emailError: CredentialsError?
    private(set) var passwordError: CredentialsError?
    private(set) var isSending = false

    /// Log in only checks that something was typed; the sign-up rules must not leak here (D32, D51).
    var canSubmit: Bool { !isSending && Field.allCases.allSatisfy { validationError(for: $0) == nil } }

    @ObservationIgnored private var edited: Set<Field> = []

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
        switch await userRepository.consumeSignOutReason() {
        case .sessionExpired: error = .sessionExpired
        case .userDeleted: notice = .userDeleted
        case .codeLinkNotUsed: notice = .codeLinkNotUsed
        case nil: break
        }
    }

    func submit() async {
        guard !isSending else { return }
        edited.formUnion(Field.allCases)
        emailError = validationError(for: .email)
        passwordError = validationError(for: .password)
        guard emailError == nil, passwordError == nil else {
            error = nil
            notice = nil
            return
        }
        // No account can have a malformed email, so answer like the API would, without a request.
        guard let email = Email(email) else {
            error = .invalidCredentials
            return
        }
        error = nil
        notice = nil
        isSending = true
        defer { isSending = false }
        do {
            // A saved session changes the session state, which swaps the root (D59); an unverified user gets a code screen instead (D26).
            if case .verificationRequired = try await authRepository.logIn(email: email, password: password) {
                router.push(AuthRoute.checkEmail)
            }
        } catch {
            self.error = error
        }
    }

    /// An edited field shows its error once the user leaves it.
    func fieldDidLoseFocus(_ field: Field) {
        guard edited.contains(field) else { return }
        setError(validationError(for: field), for: field)
    }

    /// Hands the typed email to the next screen through the repository, since routes carry no data (D9, D20).
    func showForgotPassword() async {
        await authRepository.rememberResetEmail(email.trimmingCharacters(in: .whitespacesAndNewlines))
        router.push(AuthRoute.forgotPassword)
    }

    func showSignUp() {
        router.push(AuthRoute.signUp)
    }

    /// A code link: the repository checks it against the pending flow, and the code screen on top sets its code (D26).
    /// No match, or a link of the signed-in flow: back to this screen, with the notice (D9, D27).
    func open(_ link: Link) async {
        if case .auth(let authLink) = link, await authRepository.open(authLink) { return }
        error = nil
        notice = .codeLinkNotUsed
        router.popToRoot()
    }
}

private extension LogInViewModel {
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
        case .email: email.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? .missingEmail : nil
        case .password: password.isEmpty ? .missingPassword : nil
        }
    }

    func error(for field: Field) -> CredentialsError? {
        switch field {
        case .email: emailError
        case .password: passwordError
        }
    }

    func setError(_ error: CredentialsError?, for field: Field) {
        switch field {
        case .email: emailError = error
        case .password: passwordError = error
        }
    }
}
