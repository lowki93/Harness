import Foundation
import Observation

/// The Activities tab: the Strava connection. It follows `GET /v1/strava?client=mobile`, starts the authorization, saves
/// what Strava returned and disconnects (D2). The list of activities comes with the next slice.
@MainActor
@Observable
final class ActivitiesViewModel {
    enum Phase: Equatable {
        /// Nothing read yet.
        case loading
        /// Strava is not configured for Harness (AC2).
        case unavailable
        /// Not connected: the connect card (AC3).
        case disconnected
        /// Connected (AC13).
        case connected
    }

    private(set) var phase = Phase.loading
    /// What the card says about the last attempt: cancelled, permission missing, connection ended. Kept across reads.
    private(set) var notice: AuthError?
    /// The last failure, with Retry: a read, a save or a disconnect that did not go through.
    private(set) var error: AuthError?
    /// The authorization is being opened, or the sheet is still up (AC12).
    private(set) var isConnecting = false
    /// The connection is being saved after an approval: static placeholders show (D9).
    private(set) var isSavingConnection = false
    /// The "Disconnect Strava?" alert is up (D17).
    var isConfirmingDisconnect = false

    /// Nothing read yet, and nothing failed: the screen shows a placeholder.
    var isLoading: Bool { phase == .loading && error == nil }

    @ObservationIgnored private let user: User
    @ObservationIgnored private let repository: any StravaRepository
    @ObservationIgnored private let authorization: any StravaAuthorizationRepository
    @ObservationIgnored private let launcher: any StravaAuthorizationLauncher
    /// Strava's authorization page without `state`, from the last disconnected read.
    @ObservationIgnored private var authorizeUrl: URL?

    init(
        user: User,
        repository: any StravaRepository,
        authorization: any StravaAuthorizationRepository,
        launcher: any StravaAuthorizationLauncher
    ) {
        self.user = user
        self.repository = repository
        self.authorization = authorization
        self.launcher = launcher
    }

    /// Reads the status. A notice about the last attempt stays; an earlier failure clears once a read goes through.
    func load() async {
        do {
            apply(try await repository.status())
            error = nil
        } catch {
            show(error)
        }
    }

    /// Opens Strava's authorization for the signed-in User. The answer comes back as an outcome (`observeAuthorization()`):
    /// through `.onOpenURL` for the Strava app, or here, as the callback URL, for the sheet. A closed sheet answers nothing (D8).
    func connect() async {
        guard phase == .disconnected, !isConnecting, !isSavingConnection, let authorizeUrl else { return }
        isConnecting = true
        defer { isConnecting = false }
        notice = nil
        error = nil
        let url = await authorization.start(user: user, authorizeUrl: authorizeUrl)
        guard let callback = await launcher.authorize(url: url), case .strava(let stravaReturn)? = try? linkRouter.match(url: callback) else { return }
        await authorization.handle(stravaReturn)
    }

    /// Applies each judged return until the stream ends or the caller is cancelled. A return that arrived before the screen
    /// existed is replayed first.
    func observeAuthorization() async {
        for await outcome in await authorization.outcomes() {
            await apply(outcome)
            // Read only now, so the flow's own listener, which brings the tab forward, still gets a return kept before it started.
            await authorization.discardOutcome()
        }
    }

    func requestDisconnect() {
        isConfirmingDisconnect = true
    }

    func cancelDisconnect() {
        isConfirmingDisconnect = false
    }

    /// Deletes the connection, then reads the status again: the new one carries the authorize URL to connect again (AC29).
    func confirmDisconnect() async {
        isConfirmingDisconnect = false
        do {
            try await repository.disconnect()
            notice = nil
            error = nil
            await load()
        } catch {
            await fail(error)
        }
    }
}

private extension ActivitiesViewModel {
    func apply(_ status: StravaStatus) {
        switch status {
        case .unavailable:
            phase = .unavailable
        case .disconnected(let url):
            authorizeUrl = url
            phase = .disconnected
        case .connected:
            phase = .connected
        }
    }

    func apply(_ outcome: StravaAuthorizationOutcome) async {
        switch outcome {
        case .cancelled:
            notice = .stravaCancelled
        case .approved(let code, let scope):
            await save(code: code, scope: scope)
        }
    }

    func save(code: String, scope: String) async {
        isSavingConnection = true
        defer { isSavingConnection = false }
        notice = nil
        error = nil
        do {
            try await repository.connect(code: code, scope: scope)
            await load()
        } catch {
            await fail(error)
        }
    }

    /// An ended connection is read again, so the card has a fresh authorize URL to connect with.
    func fail(_ error: AuthError) async {
        show(error)
        if error == .stravaConnectionEnded || error == .stravaNotConnected {
            await load()
        }
    }

    func show(_ error: AuthError) {
        switch error {
        // The repository ended the session: the session state swaps the root, nothing to show here (AC20).
        case .sessionExpired, .signedOut: break
        case .stravaConnectionEnded, .stravaNotConnected: notice = .stravaConnectionEnded
        case .stravaScopeMissing: notice = .stravaScopeMissing
        default: self.error = error
        }
    }
}
