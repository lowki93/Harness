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
    @ObservationIgnored private let linkObserver = LinkObserver()

    @ObservationIgnored private let authRepository: any AuthRepository
    @ObservationIgnored private let userRepository: any UserRepository
    @ObservationIgnored private let router: any RouterModel

    init(authRepository: any AuthRepository, userRepository: any UserRepository, router: any RouterModel) {
        self.authRepository = authRepository
        self.userRepository = userRepository
        self.router = router
    }

    /// Shows why the session ended, once, when the screen appears. Also starts following links for the life of this view model,
    /// so one that arrives while another screen is pushed is still routed (D30, D31, AC4).
    func load() async {
        startObservingLinks()
        switch await userRepository.consumeSignOutReason() {
        case .sessionExpired: error = .sessionExpired
        case .userDeleted: notice = .userDeleted
        case .codeLinkNotUsed: notice = .codeLinkNotUsed
        // Only the auth repository records these two.
        case .passwordReset, .secondFactorExpired, nil: break
        }
        // A reset without session or an ended second-factor step sent the user back here (AC9, AC10, AC16).
        if let reason = await authRepository.consumeLogInNotice() { notice = reason }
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
            // A saved session changes the session state, which swaps the root (D59); an unverified user gets a code screen instead (D26),
            // and a user with two-factor the second-factor step (D14).
            switch try await authRepository.logIn(email: email, password: password) {
            case .signedIn: break
            case .verificationRequired: router.push(AuthRoute.checkEmail)
            case .secondFactorRequired: router.push(AuthRoute.secondFactor)
            case .passwordChanged: break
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

    /// Reads the links the repositories keep, the one kept before this screen existed included (cold launch, D32),
    /// until the streams end or this view model is released. Started once.
    private func startObservingLinks() {
        linkObserver.start { [weak self] in
            guard let streams = await self?.linkStreams() else { return }
            await withTaskGroup(of: Void.self) { group in
                group.addTask { for await event in streams.auth { await self?.handle(event) } }
                group.addTask { for await event in streams.app { await self?.handle(event) } }
            }
        }
    }

    /// Returns once the link streams have ended and every event has been handled.
    func linksFinished() async {
        await linkObserver.finished()
    }

    private func linkStreams() async -> (auth: AsyncStream<LinkEvent<AuthLink>>, app: AsyncStream<LinkEvent<AppLink>>) {
        (await authRepository.incomingLinks(), await userRepository.incomingLinks())
    }

    /// A link of the signed-out flow. A pending flow of its kind goes to its code screen: the one shown takes the code itself,
    /// otherwise it is pushed again and reads the kept link (D30). Anything else is not used (D31, AC4, AC5).
    func handle(_ event: LinkEvent<AuthLink>) async {
        guard case .link(let link) = event else {
            if case .malformed = event { await notUsed(isMalformed: true, discard: authRepository.discardLink) }
            return
        }
        let (route, isPending): (AuthRoute, Bool) = switch link {
        case .verifyEmail: (.checkEmail, await authRepository.pendingEmail() != nil)
        case .resetPassword: (.resetPassword, await authRepository.pendingResetEmail() != nil)
        }
        if isPending {
            if currentRoute != route { router.push(route) }
        } else {
            await notUsed(isMalformed: false, discard: authRepository.discardLink)
        }
    }

    /// A link of the signed-in flow, or a malformed one: never used here (AC7, D31).
    func handle(_ event: LinkEvent<AppLink>) async {
        switch event {
        case .link: await notUsed(isMalformed: false, discard: userRepository.discardLink)
        case .malformed: await notUsed(isMalformed: true, discard: userRepository.discardLink)
        case .unused: break
        }
    }
}

private extension LogInViewModel {
    var currentRoute: AuthRoute? { router.currentRoute.wrapped as? AuthRoute }

    var isCodeScreenShown: Bool { currentRoute == .checkEmail || currentRoute == .resetPassword }

    /// With a code screen shown nothing is popped, so the pending flow stays: the screen takes the notice for a link of
    /// another flow and nothing for a malformed one. Without one: back to this screen with the notice (AC4, AC7).
    func notUsed(isMalformed: Bool, discard: () async -> Void) async {
        await discard()
        if isCodeScreenShown {
            if !isMalformed { await authRepository.reportUnusedLink() }
        } else {
            error = nil
            notice = .codeLinkNotUsed
            router.popToRoot()
        }
    }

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
