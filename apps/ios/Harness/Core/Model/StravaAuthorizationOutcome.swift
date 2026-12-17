/// What a Strava return came to once judged against the request the app started (D10, D19).
enum StravaAuthorizationOutcome: Sendable, Equatable {
    /// Both parts Strava appended to the return, ready for `POST /v1/strava/connection`.
    case approved(code: String, scope: String)
    /// Strava reported a cancel, or the return did not match the request: nothing is saved.
    case cancelled
}
