import Foundation

/// The `/v1/users` routes. The client adds the Bearer token (D48).
enum UserEndpoint: Endpoint, Equatable {
    case me

    var path: String {
        switch self {
        case .me: "/v1/users/me"
        }
    }
}
