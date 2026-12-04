import Foundation

/// The `/v1/auth` routes. `signUp`, `logIn`, `verify`, `resendVerification` and the two password-reset calls are public; the client adds the Bearer token to `logOut` (D48).
enum AuthEndpoint: Endpoint, Equatable {
    case signUp(email: Email, password: Password)
    case logIn(email: Email, password: String)
    case logOut
    case verify(token: String, code: VerificationCode)
    case resendVerification(token: String)
    case requestPasswordReset(email: Email)
    case confirmPasswordReset(token: String, code: VerificationCode, newPassword: Password)

    var path: String {
        switch self {
        case .signUp: "/v1/auth/sign-up"
        case .logIn: "/v1/auth/log-in"
        case .logOut: "/v1/auth/log-out"
        case .verify: "/v1/auth/verify"
        case .resendVerification: "/v1/auth/verification/resend"
        case .requestPasswordReset: "/v1/auth/password-reset"
        case .confirmPasswordReset: "/v1/auth/password-reset/confirm"
        }
    }

    var method: HTTPMethod {
        switch self {
        case .signUp, .logIn, .logOut, .verify, .resendVerification, .requestPasswordReset, .confirmPasswordReset: .post
        }
    }

    var requiresAuthentication: Bool {
        switch self {
        case .signUp, .logIn, .verify, .resendVerification, .requestPasswordReset, .confirmPasswordReset: false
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
        case .requestPasswordReset(let email):
            try? JSONEncoder().encode(PasswordResetRequest(email: email.rawValue))
        case .confirmPasswordReset(let token, let code, let newPassword):
            try? JSONEncoder().encode(PasswordResetConfirmation(resetToken: token, code: code.rawValue, newPassword: newPassword.rawValue))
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

    private struct PasswordResetRequest: Encodable {
        let email: String
    }

    private struct PasswordResetConfirmation: Encodable {
        let resetToken: String
        let code: String
        let newPassword: String
    }
}
