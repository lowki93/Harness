import Foundation

/// Whether the signed-in User can use Strava, as `GET /v1/strava` answers (ADR-0009).
enum StravaStatus: Sendable, Hashable {
    /// The server has no Strava app configured: nothing to connect.
    case unavailable
    /// Not connected. `authorizeUrl` is Strava's mobile authorization page, still without `state`.
    case disconnected(authorizeUrl: URL)
    case connected
}
