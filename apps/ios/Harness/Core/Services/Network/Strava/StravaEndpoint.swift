import Foundation

/// The Strava routes under `/v1/strava`. The client adds the Bearer token (D48).
enum StravaEndpoint: Endpoint, Equatable {
    case status
    case connect(code: String, scope: String)
    case disconnect

    var path: String {
        switch self {
        case .status: "/v1/strava"
        case .connect, .disconnect: "/v1/strava/connection"
        }
    }

    var method: HTTPMethod {
        switch self {
        case .status: .get
        case .connect: .post
        case .disconnect: .delete
        }
    }

    /// `client=mobile` asks for Strava's mobile authorization URL, returning to `harness://…/strava` (D24).
    var queryItems: [URLQueryItem] {
        switch self {
        case .status: [URLQueryItem(name: "client", value: "mobile")]
        case .connect, .disconnect: []
        }
    }

    var body: Data? {
        switch self {
        case .connect(let code, let scope):
            try? JSONEncoder().encode(StravaConnectionRequestAPIModel(code: code, scope: scope))
        case .status, .disconnect:
            nil
        }
    }
}
