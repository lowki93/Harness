import Observation
import SwiftRouting

@MainActor
@Observable
final class SignedInViewModel {
    /// From the signed-in state that shows this screen, so it is there on the first frame;
    /// then it follows the session state, since the flow keeps this view model across an email change (D27).
    private(set) var email: String
    /// What the profile store holds (D22); `nil` until a read, a save or a stream event writes it.
    private var storedProfile: Profile?
    /// The read failed with the store still empty: the card shows the plain email card instead of loading for ever (D24).
    private var loadFailed = false
    private(set) var isLoggingOut = false
    /// What the last change came to, announced under the email card.
    private(set) var status: ChangeStatus?

    /// What the card shows: the stored profile, or only the email until there is one. The email always follows the session.
    var profile: Profile {
        guard let storedProfile else { return Profile(email: email) }
        return Profile(email: email, username: storedProfile.username, fullName: storedProfile.fullName, avatarURL: storedProfile.avatarURL)
    }

    /// The store is empty and the read has not failed: the card shows its static loading variant (D24, AC18).
    var isLoadingProfile: Bool {
        storedProfile == nil && !loadFailed
    }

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

    /// Follows the profile store until the stream ends or the caller is cancelled: another device's change shows with no action (D22).
    func observeProfile() async {
        for await profile in await userRepository.profileStates() {
            storedProfile = profile
        }
    }

    /// Asks for the profile each time the screen appears; the repository makes no request while the stream is live (D10, AC7).
    /// A failure with an empty store ends the loading card; a rejected session is ended by the repository.
    func refreshProfile() async {
        do {
            try await userRepository.refreshProfileUnlessLive()
        } catch {
            loadFailed = storedProfile == nil
        }
    }

    /// Reads the one-shot status of a change that just ended; it stays until the user leaves for another change, so the next one is announced again.
    func refreshStatus() async {
        if let status = await userRepository.consumeChangeStatus() {
            self.status = status
        }
    }

    /// A code link: the repository checks it against the pending email change, and the code screen on top sets its code (D26).
    /// No match, or a link of the signed-out flow: back to this screen, with the notice (D9, D27).
    func open(_ link: Link) async {
        if case .app(let appLink) = link, await userRepository.open(appLink) { return }
        status = .codeLinkNotUsed
        router.popToRoot()
    }

    func showProfile() {
        status = nil
        router.push(AppRoute.profile)
    }

    func showSecurity() {
        status = nil
        router.push(AppRoute.security)
    }

    func showDevices() {
        status = nil
        router.push(AppRoute.devices)
    }

    /// The repository always clears the local session, even when the API call fails;
    /// the session state then swaps the root back to Log in (D59).
    func logOut() async {
        guard !isLoggingOut else { return }
        isLoggingOut = true
        await authRepository.logOut()
    }
}
