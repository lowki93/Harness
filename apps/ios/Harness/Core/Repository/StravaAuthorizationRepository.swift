import Foundation

/// The pending Strava authorization of this app, in memory only: a restart drops it by design (D19, D28).
protocol StravaAuthorizationRepository: Sendable {
    /// Starts a request for `user`, replacing any earlier one, and returns `authorizeUrl` with a fresh random `state`.
    func start(user: User, authorizeUrl: URL) async -> URL
    /// Judges a return once, against the request and the User signed in now, and publishes the outcome.
    /// Nothing is published while no User is signed in. A request is single use: it is cleared by every judged return.
    func handle(_ stravaReturn: StravaReturn) async
    /// The kept outcome first, if any, then each new one: a screen built after the return still gets it.
    func outcomes() async -> AsyncStream<StravaAuthorizationOutcome>
    /// The kept outcome has been read: nothing is replayed to the next listener.
    func discardOutcome() async
}

actor DefaultStravaAuthorizationRepository: StravaAuthorizationRepository {
    struct Pending {
        let state: String
        let user: User
    }

    private let storage: any SessionStorage
    private let makeState: @Sendable () -> String
    private let slot = LinkSlot<StravaAuthorizationOutcome>()
    private var pending: Pending?

    /// `storage` tells who is signed in when a return arrives. Production states are random UUIDs; tests inject their own.
    init(storage: any SessionStorage, makeState: @escaping @Sendable () -> String = { UUID().uuidString }) {
        self.storage = storage
        self.makeState = makeState
    }

    func start(user: User, authorizeUrl: URL) async -> URL {
        let state = makeState()
        pending = Pending(state: state, user: user)
        guard var components = URLComponents(url: authorizeUrl, resolvingAgainstBaseURL: false) else { return authorizeUrl }
        components.queryItems = (components.queryItems ?? []) + [URLQueryItem(name: "state", value: state)]
        return components.url ?? authorizeUrl
    }

    func handle(_ stravaReturn: StravaReturn) async {
        guard let signedIn = await signedInUser() else { return }
        let request = pending
        pending = nil
        await slot.keep(outcome(of: stravaReturn, for: request, signedIn: signedIn))
    }

    func outcomes() async -> AsyncStream<StravaAuthorizationOutcome> {
        await slot.stream()
    }

    func discardOutcome() async {
        await slot.discard()
    }
}

private extension DefaultStravaAuthorizationRepository {
    /// A Keychain read error reads as nobody signed in: the return is ignored, never saved.
    func signedInUser() async -> User? {
        guard let session = try? await storage.load() else { return nil }
        return User(email: session.email)
    }

    func outcome(of stravaReturn: StravaReturn, for request: Pending?, signedIn: User) -> StravaAuthorizationOutcome {
        guard
            let request,
            request.state == stravaReturn.state,
            request.user == signedIn,
            stravaReturn.error == nil,
            let code = stravaReturn.code, !code.isEmpty,
            let scope = stravaReturn.scope, !scope.isEmpty
        else { return .cancelled }
        return .approved(code: code, scope: scope)
    }
}
