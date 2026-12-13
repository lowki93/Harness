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
    /// The tab bar, to bring Settings forward when a link arrives while another tab is selected; `nil` outside a tab bar.
    @ObservationIgnored private let tabRouter: (any TabRouterModel)?
    @ObservationIgnored private let linkObserver = LinkObserver()

    init(user: User, authRepository: any AuthRepository, userRepository: any UserRepository, router: any RouterModel, tabRouter: (any TabRouterModel)? = nil) {
        self.email = user.email
        self.authRepository = authRepository
        self.userRepository = userRepository
        self.router = router
        self.tabRouter = tabRouter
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

    /// Starts following links for the life of this view model, so one that arrives while another screen is pushed is still
    /// routed (D30, D31, AC4). The one kept before this screen existed is read first (cold launch, D32). Started once.
    func load() {
        linkObserver.start { [weak self] in
            guard let streams = await self?.linkStreams() else { return }
            await withTaskGroup(of: Void.self) { group in
                group.addTask { for await event in streams.app { await self?.handle(event) } }
                group.addTask { for await event in streams.auth { await self?.handle(event) } }
            }
        }
    }

    /// Returns once the link streams have ended and every event has been handled.
    func linksFinished() async {
        await linkObserver.finished()
    }

    private func linkStreams() async -> (app: AsyncStream<LinkEvent<AppLink>>, auth: AsyncStream<LinkEvent<AuthLink>>) {
        (await userRepository.incomingLinks(), await authRepository.incomingLinks())
    }

    /// A link of the signed-in flow. A pending email change goes to its code screen: the one shown takes the code itself,
    /// otherwise it is pushed again and reads the kept link (D30). Anything else is not used (D31, AC4, AC5).
    func handle(_ event: LinkEvent<AppLink>) async {
        switch event {
        case .link(.confirmEmail):
            if await userRepository.pendingEmailChange() != nil {
                tabRouter?.change(tab: AppTab.settings)
                if currentRoute != .confirmEmail { router.push(AppRoute.confirmEmail) }
            } else {
                await notUsed(isMalformed: false, discard: userRepository.discardLink)
            }
        case .malformed: await notUsed(isMalformed: true, discard: userRepository.discardLink)
        case .unused: break
        }
    }

    /// A link of the signed-out flow: never used here (D31).
    func handle(_ event: LinkEvent<AuthLink>) async {
        switch event {
        case .link: await notUsed(isMalformed: false, discard: authRepository.discardLink)
        case .malformed: await notUsed(isMalformed: true, discard: authRepository.discardLink)
        case .unused: break
        }
    }

    func showProfile() {
        status = nil
        router.push(AppRoute.profile)
    }

    func showSecurity() {
        status = nil
        router.push(AppRoute.security)
    }

    func showNotifications() {
        status = nil
        router.push(AppRoute.notificationSettings)
    }

    /// The repository always clears the local session, even when the API call fails;
    /// the session state then swaps the root back to Log in (D59).
    func logOut() async {
        guard !isLoggingOut else { return }
        isLoggingOut = true
        await authRepository.logOut()
    }
}

private extension SignedInViewModel {
    var currentRoute: AppRoute? { router.currentRoute.wrapped as? AppRoute }

    /// With Confirm email shown nothing is popped, so leaving it does not cancel the change: it takes the notice for a link of
    /// another flow and nothing for a malformed one. Without it: back to this screen with the notice (AC4, AC5, AC7).
    func notUsed(isMalformed: Bool, discard: () async -> Void) async {
        tabRouter?.change(tab: AppTab.settings)
        await discard()
        if currentRoute == .confirmEmail {
            if !isMalformed { await userRepository.reportUnusedLink() }
        } else {
            status = .codeLinkNotUsed
            router.popToRoot()
        }
    }
}
