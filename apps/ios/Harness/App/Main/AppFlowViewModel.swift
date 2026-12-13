import Observation

@MainActor
@Observable
final class AppFlowViewModel {
    private let email: String
    /// What the profile store holds (D22); `nil` until a read, a save or a stream event writes it.
    private var storedProfile: Profile?

    /// What the Settings tab icon shows: the stored profile, or only the email, so the initials are there from the first frame.
    var profile: Profile {
        storedProfile ?? Profile(email: email)
    }

    @ObservationIgnored private let userRepository: any UserRepository

    init(user: User, userRepository: any UserRepository) {
        self.email = user.email
        self.userRepository = userRepository
    }

    /// Follows the profile store until the stream ends or the caller is cancelled: a photo uploaded, replaced or removed here,
    /// or on another Device, changes the tab icon with no action (D28).
    func observeProfile() async {
        for await profile in await userRepository.profileStates() {
            storedProfile = profile
        }
    }
}
