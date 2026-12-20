import Foundation

/// The `/v1/sessions` routes: the devices signed in to the account. The client adds the Bearer token (D48).
enum SessionEndpoint: Endpoint, Equatable {
    case sessions
    case logOutSession(id: String)
    case logOutOtherSessions

    var path: String {
        switch self {
        case .sessions: "/v1/sessions"
        case .logOutSession(let id): "/v1/sessions/\(id)/log-out"
        case .logOutOtherSessions: "/v1/sessions/log-out-others"
        }
    }

    var method: HTTPMethod {
        switch self {
        case .sessions: .get
        case .logOutSession, .logOutOtherSessions: .post
        }
    }

    var body: Data? { nil }
}
