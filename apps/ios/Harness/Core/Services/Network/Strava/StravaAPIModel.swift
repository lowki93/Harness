import Foundation

/// `StravaStatus` of `GET /v1/strava`: a `status` tag, with `authorizeUrl` only when disconnected.
struct StravaStatusAPIModel: Decodable, Sendable {
    let status: String
    let authorizeUrl: String?
}

extension StravaStatusAPIModel: ModelConvertible {
    func toModel() throws -> StravaStatus {
        switch (status, authorizeUrl.flatMap(URL.init(string:))) {
        case ("unavailable", _): .unavailable
        case ("connected", _): .connected
        case ("disconnected", let url?): .disconnected(authorizeUrl: url)
        default: throw URLError(.cannotParseResponse)
        }
    }
}

/// Body of `POST /v1/strava/connection`: what Strava appended to the return.
struct StravaConnectionRequestAPIModel: Encodable, Sendable {
    let code: String
    let scope: String
}
