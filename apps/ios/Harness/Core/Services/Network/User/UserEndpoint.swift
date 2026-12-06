import Foundation

/// The `/v1/users` routes. The client adds the Bearer token (D48).
enum UserEndpoint: Endpoint, Equatable {
    case me
    case updateProfile(username: Username?, fullName: FullName?)
    case changePassword(currentPassword: String, newPassword: Password)
    case requestEmailChange(newEmail: Email, currentPassword: String)
    case confirmEmailChange(code: VerificationCode)
    case resendEmailChange
    case deleteUser(currentPassword: String)
    case sessions
    case logOutSession(id: String)
    case logOutOtherSessions

    var path: String {
        switch self {
        case .me: "/v1/users/me"
        case .updateProfile: "/v1/users/me/profile"
        case .changePassword: "/v1/users/me/password"
        case .requestEmailChange: "/v1/users/me/email"
        case .confirmEmailChange: "/v1/users/me/email/verify"
        case .resendEmailChange: "/v1/users/me/email/resend"
        case .deleteUser: "/v1/users/me/delete"
        case .sessions: "/v1/users/me/sessions"
        case .logOutSession(let id): "/v1/users/me/sessions/\(id)/log-out"
        case .logOutOtherSessions: "/v1/users/me/sessions/log-out-others"
        }
    }

    var method: HTTPMethod {
        switch self {
        case .me, .sessions: .get
        case .updateProfile: .put
        case .changePassword, .requestEmailChange, .confirmEmailChange, .resendEmailChange, .deleteUser, .logOutSession, .logOutOtherSessions: .post
        }
    }

    var body: Data? {
        switch self {
        case .updateProfile(let username, let fullName):
            try? JSONEncoder().encode(UpdateProfileRequestAPIModel(username: username?.rawValue, fullName: fullName?.rawValue))
        case .changePassword(let currentPassword, let newPassword):
            try? JSONEncoder().encode(ChangePasswordRequestAPIModel(currentPassword: currentPassword, newPassword: newPassword.rawValue))
        case .requestEmailChange(let newEmail, let currentPassword):
            try? JSONEncoder().encode(ChangeEmailRequestAPIModel(newEmail: newEmail.rawValue, currentPassword: currentPassword))
        case .confirmEmailChange(let code):
            try? JSONEncoder().encode(ConfirmEmailChangeRequestAPIModel(code: code.rawValue))
        case .deleteUser(let currentPassword):
            try? JSONEncoder().encode(DeleteUserRequestAPIModel(currentPassword: currentPassword))
        case .me, .resendEmailChange, .sessions, .logOutSession, .logOutOtherSessions:
            nil
        }
    }
}
