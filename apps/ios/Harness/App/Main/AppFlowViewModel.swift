import Observation
import UIKit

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

    /// The profile photo the tab icon draws; `nil` while it loads, when there is none or it cannot be read: the icon shows the initials.
    private(set) var tabPhoto: UIImage?

    /// The tab shown. The app opens on Settings, so opening it never marks notifications read (D3, AC1).
    var selectedTab = AppTab.settings

    @ObservationIgnored private let userRepository: any UserRepository
    @ObservationIgnored private let imageLoader: any AvatarImageLoader
    @ObservationIgnored private let stravaAuthorization: any StravaAuthorizationRepository

    init(user: User, userRepository: any UserRepository, imageLoader: any AvatarImageLoader, stravaAuthorization: any StravaAuthorizationRepository) {
        self.email = user.email
        self.userRepository = userRepository
        self.imageLoader = imageLoader
        self.stravaAuthorization = stravaAuthorization
    }

    /// Brings Activities forward each time a Strava return has been judged, whatever it came to: the result shows there (D7).
    /// Runs until the stream ends or the caller is cancelled.
    func observeStravaReturns() async {
        for await _ in await stravaAuthorization.outcomes() {
            selectedTab = .activities
        }
    }

    /// Follows the profile store until the stream ends or the caller is cancelled: a photo uploaded, replaced or removed here,
    /// or on another Device, changes the tab icon with no action (D28).
    func observeProfile() async {
        for await profile in await userRepository.profileStates() {
            storedProfile = profile
        }
    }

    /// Loads the photo of the current profile for the tab icon. Run by the flow screen's `.task(id:)` on the photo URL, which is a
    /// view that is on screen, unlike the tab item. A photo that arrives after the URL changed again is dropped.
    func loadPhoto() async {
        let url = profile.avatarURL
        guard let url else {
            tabPhoto = nil
            return
        }
        let photo = await imageLoader.image(at: url)
        guard !Task.isCancelled, profile.avatarURL == url else { return }
        tabPhoto = photo
    }
}
