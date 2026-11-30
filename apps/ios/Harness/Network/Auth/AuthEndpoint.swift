import Foundation

/// The `/v1` identity routes. Authenticated cases take the Bearer token from the caller (D35).
enum AuthEndpoint: Endpoint, Equatable {
    case signUp(email: String, password: String)
    case logIn(email: String, password: String)
    case logOut(token: String)
    case me(token: String)

    var path: String {
        switch self {
        case .signUp: "/v1/auth/sign-up"
        case .logIn: "/v1/auth/log-in"
        case .logOut: "/v1/auth/log-out"
        case .me: "/v1/users/me"
        }
    }

    var method: HTTPMethod {
        switch self {
        case .signUp, .logIn, .logOut: .post
        case .me: .get
        }
    }

    var headers: [String: String] {
        switch self {
        case .signUp, .logIn: [:]
        case .logOut(let token), .me(let token): ["Authorization": "Bearer \(token)"]
        }
    }

    var body: Data? {
        switch self {
        case .signUp(let email, let password), .logIn(let email, let password):
            try? JSONEncoder().encode(Credentials(email: email, password: password))
        case .logOut, .me:
            nil
        }
    }

    private struct Credentials: Encodable {
        let email: String
        let password: String
    }
}
