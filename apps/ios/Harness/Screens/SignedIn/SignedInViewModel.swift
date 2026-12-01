import Observation
import SwiftRouting

@MainActor
@Observable
final class SignedInViewModel {
    /// `nil` until the stored user is read.
    private(set) var email: String?
    private(set) var isLoggingOut = false

    @ObservationIgnored private let verifiesSession: Bool
    @ObservationIgnored private let userRepository: any UserRepository
    @ObservationIgnored private let authRepository: any AuthRepository
    @ObservationIgnored private let router: any RouterModel
    @ObservationIgnored private var verification: Task<Void, Never>?
    /// Set once this screen is no longer the current session, so a late verification result is ignored.
    @ObservationIgnored private var isEnded = false

    init(verifiesSession: Bool, userRepository: any UserRepository, authRepository: any AuthRepository, router: any RouterModel) {
        self.verifiesSession = verifiesSession
        self.userRepository = userRepository
        self.authRepository = authRepository
        self.router = router
    }

    /// Shows the user kept on the device, without any request.
    func load() async {
        email = await userRepository.currentUser()?.email
    }

    /// Returns to Log in even when the API call fails: the repository always clears the local session.
    func logOut() async {
        guard !isLoggingOut else { return }
        isLoggingOut = true
        end()
        await authRepository.logOut()
        router.update(root: AppRoute.logIn)
    }

    /// Checks a stored session once: expired or rejected goes back to Log in, a transport error stays signed in.
    func verify() async {
        guard verifiesSession, !isEnded, verification == nil else { return }
        let task = Task { await runVerification() }
        verification = task
        await withTaskCancellationHandler {
            await task.value
        } onCancel: {
            task.cancel()
        }
    }
}

private extension SignedInViewModel {
    func runVerification() async {
        do {
            let user = try await userRepository.refreshCurrentUser()
            guard !Task.isCancelled, !isEnded else { return }
            email = user.email
        } catch {
            guard !Task.isCancelled, !isEnded else { return }
            switch error {
            case .sessionExpired, .signedOut:
                end()
                router.update(root: AppRoute.logIn)
            default:
                break
            }
        }
    }

    func end() {
        isEnded = true
        verification?.cancel()
    }
}
