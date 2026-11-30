import Observation
import SwiftRouting

@MainActor
@Observable
final class SignedInViewModel {
    let email: String
    private(set) var isLoggingOut = false

    @ObservationIgnored private let verifiesSession: Bool
    @ObservationIgnored private let repository: any AuthRepository
    @ObservationIgnored private let router: any RouterModel
    @ObservationIgnored private var verification: Task<Void, Never>?
    /// Set once this screen is no longer the current session, so a late verification result is ignored.
    @ObservationIgnored private var isEnded = false

    init(email: String, verifiesSession: Bool, repository: any AuthRepository, router: any RouterModel) {
        self.email = email
        self.verifiesSession = verifiesSession
        self.repository = repository
        self.router = router
    }

    /// Returns to Log in even when the API call fails: the repository always clears the local session.
    func logOut() async {
        guard !isLoggingOut else { return }
        isLoggingOut = true
        end()
        await repository.logOut()
        router.update(root: AppRoute.logIn(notice: nil))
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
            _ = try await repository.verifySession()
        } catch {
            guard !Task.isCancelled, !isEnded else { return }
            switch error {
            case .sessionExpired:
                end()
                router.update(root: AppRoute.logIn(notice: .sessionExpired))
            case .signedOut:
                end()
                router.update(root: AppRoute.logIn(notice: nil))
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
