import Foundation

/// The `/v1/passkeys` routes. The client adds the Bearer token (D48).
enum PasskeyEndpoint: Endpoint, Equatable {
    /// The passkeys of the user: the app only counts them (D18).
    case passkeys

    var path: String {
        switch self {
        case .passkeys: "/v1/passkeys"
        }
    }

    var method: HTTPMethod { .get }

    var body: Data? { nil }
}
