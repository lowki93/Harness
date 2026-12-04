import Foundation

/// The `/v1/users` routes. The client adds the Bearer token (D48).
enum UserEndpoint: Endpoint, Equatable {
    case me
    case changePassword(currentPassword: String, newPassword: Password)
    case requestEmailChange(newEmail: Email, currentPassword: String)
    case confirmEmailChange(code: VerificationCode)
    case resendEmailChange

    var path: String {
        switch self {
        case .me: "/v1/users/me"
        case .changePassword: "/v1/users/me/password"
        case .requestEmailChange: "/v1/users/me/email"
        case .confirmEmailChange: "/v1/users/me/email/verify"
        case .resendEmailChange: "/v1/users/me/email/resend"
        }
    }

    var method: HTTPMethod {
        switch self {
        case .me: .get
        case .changePassword, .requestEmailChange, .confirmEmailChange, .resendEmailChange: .post
        }
    }

    var body: Data? {
        switch self {
        case .changePassword(let currentPassword, let newPassword):
            try? JSONEncoder().encode(ChangePasswordRequestAPIModel(currentPassword: currentPassword, newPassword: newPassword.rawValue))
        case .requestEmailChange(let newEmail, let currentPassword):
            try? JSONEncoder().encode(ChangeEmailRequestAPIModel(newEmail: newEmail.rawValue, currentPassword: currentPassword))
        case .confirmEmailChange(let code):
            try? JSONEncoder().encode(ConfirmEmailChangeRequestAPIModel(code: code.rawValue))
        case .me, .resendEmailChange:
            nil
        }
    }
}
