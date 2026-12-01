import Observation

@MainActor
@Observable
final class SignedInViewModel {
    /// From the signed-in state that shows this screen, so it is there on the first frame.
    let email: String
    private(set) var isLoggingOut = false

    @ObservationIgnored private let authRepository: any AuthRepository

    init(user: User, authRepository: any AuthRepository) {
        self.email = user.email
        self.authRepository = authRepository
    }

    /// The repository always clears the local session, even when the API call fails;
    /// the session state then swaps the root back to Log in (D59).
    func logOut() async {
        guard !isLoggingOut else { return }
        isLoggingOut = true
        await authRepository.logOut()
    }
}
