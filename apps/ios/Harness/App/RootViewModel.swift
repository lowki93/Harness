import Foundation
import Observation

/// Follows the session state that drives which flow is shown (D59), without any request for the first value (works offline).
@MainActor
@Observable
final class RootViewModel {
    /// `nil` until the first value.
    private(set) var state: SessionState?
    /// Goes up by one per signal that the user's notifications changed on the profile stream (D22): the signed-in flow watches it.
    private(set) var notificationsChanges = 0

    @ObservationIgnored private let repository: any UserRepository
    @ObservationIgnored private let authRepository: any AuthRepository
    @ObservationIgnored private let stravaAuthorization: any StravaAuthorizationRepository
    @ObservationIgnored private let clock: any Clock<Duration>
    /// A value in `0...1`; injected so the reconnect delays are exact in tests.
    @ObservationIgnored private let jitter: @Sendable () -> Double
    /// Hands over, once, the URL that reached the app before this root existed (D32).
    @ObservationIgnored private let takePendingURL: @MainActor () -> URL?

    init(
        repository: any UserRepository,
        authRepository: any AuthRepository,
        stravaAuthorization: any StravaAuthorizationRepository,
        clock: any Clock<Duration> = ContinuousClock(),
        jitter: @escaping @Sendable () -> Double = { .random(in: 0...1) },
        takePendingURL: @escaping @MainActor () -> URL? = { nil }
    ) {
        self.repository = repository
        self.authRepository = authRepository
        self.stravaAuthorization = stravaAuthorization
        self.clock = clock
        self.jitter = jitter
        self.takePendingURL = takePendingURL
    }

    /// Returns when the stream ends or the calling task is cancelled, once the launch check has finished too.
    func observe() async {
        var states = await repository.sessionStates().makeAsyncIterator()
        guard let first = await states.next() else { return }
        state = first
        // Only a session restored at launch is checked (D16): a log in or sign up has just been answered by the API.
        async let launchCheck: Void = refreshIfRestored(first)
        while let next = await states.next() {
            state = next
        }
        await launchCheck
    }

    /// Hands an incoming link to the repository of its flow, which keeps it until a screen reads it (D32).
    /// A Strava return goes to the pending authorization, which judges it against the signed-in User (D28).
    func open(_ link: Link) async {
        switch link {
        case .auth(let authLink): await authRepository.open(authLink)
        case .app(let appLink): await repository.open(appLink)
        case .strava(let stravaReturn): await stravaAuthorization.handle(stravaReturn)
        }
    }

    /// Opens the URL that arrived during startup, before this view model existed, if there is one.
    func openPendingLink() async {
        if let url = takePendingURL() { await open(url: url) }
    }

    /// An https URL under `/code-link/` that does not parse is kept as malformed (AC7); any other URL is ignored (D10).
    func open(url: URL) async {
        if let link = try? linkRouter.match(url: url) {
            await open(link)
        } else if url.scheme == "https", url.path.hasPrefix("/code-link/") {
            await repository.openMalformedLink()
        }
    }

    /// Keeps the profile stream open while signed in and in the foreground, and returns otherwise. Cancelling the task
    /// closes the stream (D25). A dropped or ended stream is reopened after 1 s, doubling to 30 s, plus up to 25 % jitter;
    /// the server sends the profile first on every connection, so each reconnect catches the store up (D23).
    /// A rejected session ends the loop: the repository has already cleared it and the state change swaps the flow.
    func followProfile(isActive: Bool) async {
        var attempt = 0
        while isActive, !Task.isCancelled, case .signedIn = state {
            do {
                try await repository.followProfileEvents { [weak self] in self?.notificationsChanges += 1 }
                attempt = 0
            } catch .sessionExpired, .signedOut {
                return
            } catch {
                // Anything else is the connection: nothing to show (D12), try again.
            }
            guard (try? await clock.sleep(for: reconnectDelay(attempt: attempt))) != nil else { return }
            attempt += 1
        }
    }
}

private extension RootViewModel {
    func reconnectDelay(attempt: Int) -> Duration {
        let seconds = min(Double(sign: .plus, exponent: attempt, significand: 1), 30)
        return .seconds(seconds * (1 + 0.25 * jitter()))
    }

    /// An expired or rejected session is cleared by the repository, which publishes signed out;
    /// a transport error keeps the user signed in. The result needs no handling here.
    func refreshIfRestored(_ first: SessionState) async {
        guard case .signedIn = first else { return }
        _ = try? await repository.refreshCurrentUser()
    }
}
