import Observation
import SwiftRouting

@MainActor
@Observable
final class SignedInViewModel {
    /// From the signed-in state that shows this screen, so it is there on the first frame;
    /// then it follows the session state, since the flow keeps this view model across an email change (D27).
    private(set) var email: String
    private(set) var isLoggingOut = false
    /// What the last change came to, announced under the email card.
    private(set) var status: ChangeStatus?

    @ObservationIgnored private let authRepository: any AuthRepository
    @ObservationIgnored private let userRepository: any UserRepository
    @ObservationIgnored private let router: any RouterModel

    init(user: User, authRepository: any AuthRepository, userRepository: any UserRepository, router: any RouterModel) {
        self.email = user.email
        self.authRepository = authRepository
        self.userRepository = userRepository
        self.router = router
    }

    /// Follows the session state until the stream ends or the caller is cancelled: a confirmed email change shows here.
    func observeSession() async {
        for await state in await userRepository.sessionStates() {
            if case .signedIn(let user) = state { email = user.email }
        }
    }

    /// Reads the one-shot status of a change that just ended; it stays until the user leaves for another change, so the next one is announced again.
    func refreshStatus() async {
        if let status = await userRepository.consumeChangeStatus() {
            self.status = status
        }
    }

    func showChangePassword() {
        status = nil
        router.push(AppRoute.changePassword)
    }

    func showDeleteUser() {
        status = nil
        router.push(AppRoute.deleteUser)
    }

    func showDevices() {
        status = nil
        router.push(AppRoute.devices)
    }

    func showChangeEmail() {
        status = nil
        router.push(AppRoute.changeEmail)
    }

    /// The repository always clears the local session, even when the API call fails;
    /// the session state then swaps the root back to Log in (D59).
    func logOut() async {
        guard !isLoggingOut else { return }
        isLoggingOut = true
        await authRepository.logOut()
    }
}
