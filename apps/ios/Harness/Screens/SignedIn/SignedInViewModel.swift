import Observation

@MainActor
@Observable
final class SignedInViewModel {
    /// `nil` until the stored user is read.
    private(set) var email: String?
    private(set) var isLoggingOut = false

    @ObservationIgnored private let userRepository: any UserRepository
    @ObservationIgnored private let authRepository: any AuthRepository

    init(userRepository: any UserRepository, authRepository: any AuthRepository) {
        self.userRepository = userRepository
        self.authRepository = authRepository
    }

    /// Shows the user kept on the device, without any request.
    func load() async {
        email = await userRepository.currentUser()?.email
    }

    /// The repository always clears the local session, even when the API call fails;
    /// the session state then swaps the root back to Log in (D59).
    func logOut() async {
        guard !isLoggingOut else { return }
        isLoggingOut = true
        await authRepository.logOut()
    }
}
