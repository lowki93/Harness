import Foundation

/// The `/v1/auth` routes. `signUp`, `logIn`, `verify` and `resendVerification` are public; the client adds the Bearer token to `logOut` (D48).
enum AuthEndpoint: Endpoint, Equatable {
    case signUp(email: Email, password: Password)
    case logIn(email: Email, password: String)
    case logOut
    case verify(token: String, code: VerificationCode)
    case resendVerification(token: String)

    var path: String {
        switch self {
        case .signUp: "/v1/auth/sign-up"
        case .logIn: "/v1/auth/log-in"
        case .logOut: "/v1/auth/log-out"
        case .verify: "/v1/auth/verify"
        case .resendVerification: "/v1/auth/verification/resend"
        }
    }

    var method: HTTPMethod {
        switch self {
        case .signUp, .logIn, .logOut, .verify, .resendVerification: .post
        }
    }

    var requiresAuthentication: Bool {
        switch self {
        case .signUp, .logIn, .verify, .resendVerification: false
        case .logOut: true
        }
    }

    var body: Data? {
        switch self {
        case .signUp(let email, let password):
            try? JSONEncoder().encode(Credentials(email: email.rawValue, password: password.rawValue))
        case .logIn(let email, let password):
            try? JSONEncoder().encode(Credentials(email: email.rawValue, password: password))
        case .verify(let token, let code):
            try? JSONEncoder().encode(Verification(verificationToken: token, code: code.rawValue))
        case .resendVerification(let token):
            try? JSONEncoder().encode(Resend(verificationToken: token))
        case .logOut:
            nil
        }
    }

    private struct Credentials: Encodable {
        let email: String
        let password: String
    }

    private struct Verification: Encodable {
        let verificationToken: String
        let code: String
    }

    private struct Resend: Encodable {
        let verificationToken: String
    }
}
