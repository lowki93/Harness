import Foundation

/// The `/v1/events` server-sent event stream. The client adds the Bearer token (D48).
enum EventEndpoint: Endpoint, Equatable {
    /// The profile changes and the notifications signal of the signed-in user (D17).
    case profileEvents

    var path: String {
        switch self {
        case .profileEvents: "/v1/events"
        }
    }

    var method: HTTPMethod { .get }

    var body: Data? { nil }
}
