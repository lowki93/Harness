import Foundation

/// The `/v1/auth` routes. `signUp` and `logIn` are public; the client adds the Bearer token to `logOut` (D48).
enum AuthEndpoint: Endpoint, Equatable {
    case signUp(email: Email, password: Password)
    case logIn(email: Email, password: String)
    case logOut

    var path: String {
        switch self {
        case .signUp: "/v1/auth/sign-up"
        case .logIn: "/v1/auth/log-in"
        case .logOut: "/v1/auth/log-out"
        }
    }

    var method: HTTPMethod {
        switch self {
        case .signUp, .logIn, .logOut: .post
        }
    }

    var requiresAuthentication: Bool {
        switch self {
        case .signUp, .logIn: false
        case .logOut: true
        }
    }

    var body: Data? {
        switch self {
        case .signUp(let email, let password):
            try? JSONEncoder().encode(Credentials(email: email.rawValue, password: password.rawValue))
        case .logIn(let email, let password):
            try? JSONEncoder().encode(Credentials(email: email.rawValue, password: password))
        case .logOut:
            nil
        }
    }

    private struct Credentials: Encodable {
        let email: String
        let password: String
    }
}
