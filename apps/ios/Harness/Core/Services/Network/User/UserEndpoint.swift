import Foundation

/// The `/v1/users` routes. The client adds the Bearer token (D48).
enum UserEndpoint: Endpoint, Equatable {
    case me
    /// The server-sent event stream of profile changes (D17).
    case events
    case updateProfile(username: Username?, fullName: FullName?)
    case requestAvatarUpload(contentType: String, contentLength: Int)
    case confirmAvatar(key: String)
    case removeAvatar
    case changePassword(currentPassword: String, newPassword: Password)
    case requestEmailChange(newEmail: Email, currentPassword: String)
    case confirmEmailChange(code: VerificationCode)
    case resendEmailChange
    case deleteUser(currentPassword: String)
    case sessions
    case logOutSession(id: String)
    case logOutOtherSessions
    /// The passkeys of the user: the app only counts them (D18).
    case passkeys

    var path: String {
        switch self {
        case .me: "/v1/users/me"
        case .events: "/v1/users/me/events"
        case .updateProfile: "/v1/users/me/profile"
        case .requestAvatarUpload: "/v1/users/me/avatar/upload"
        case .confirmAvatar, .removeAvatar: "/v1/users/me/avatar"
        case .changePassword: "/v1/users/me/password"
        case .requestEmailChange: "/v1/users/me/email"
        case .confirmEmailChange: "/v1/users/me/email/verify"
        case .resendEmailChange: "/v1/users/me/email/resend"
        case .deleteUser: "/v1/users/me/delete"
        case .sessions: "/v1/users/me/sessions"
        case .logOutSession(let id): "/v1/users/me/sessions/\(id)/log-out"
        case .logOutOtherSessions: "/v1/users/me/sessions/log-out-others"
        case .passkeys: "/v1/users/me/passkeys"
        }
    }

    var method: HTTPMethod {
        switch self {
        case .me, .events, .sessions, .passkeys: .get
        case .updateProfile, .confirmAvatar: .put
        case .removeAvatar: .delete
        case .requestAvatarUpload, .changePassword, .requestEmailChange, .confirmEmailChange, .resendEmailChange, .deleteUser, .logOutSession, .logOutOtherSessions: .post
        }
    }

    var body: Data? {
        switch self {
        case .updateProfile(let username, let fullName):
            try? JSONEncoder().encode(UpdateProfileRequestAPIModel(username: username?.rawValue, fullName: fullName?.rawValue))
        case .requestAvatarUpload(let contentType, let contentLength):
            try? JSONEncoder().encode(AvatarUploadRequestAPIModel(contentType: contentType, contentLength: contentLength))
        case .confirmAvatar(let key):
            try? JSONEncoder().encode(ConfirmAvatarRequestAPIModel(key: key))
        case .changePassword(let currentPassword, let newPassword):
            try? JSONEncoder().encode(ChangePasswordRequestAPIModel(currentPassword: currentPassword, newPassword: newPassword.rawValue))
        case .requestEmailChange(let newEmail, let currentPassword):
            try? JSONEncoder().encode(ChangeEmailRequestAPIModel(newEmail: newEmail.rawValue, currentPassword: currentPassword))
        case .confirmEmailChange(let code):
            try? JSONEncoder().encode(ConfirmEmailChangeRequestAPIModel(code: code.rawValue))
        case .deleteUser(let currentPassword):
            try? JSONEncoder().encode(DeleteUserRequestAPIModel(currentPassword: currentPassword))
        case .me, .events, .removeAvatar, .resendEmailChange, .sessions, .logOutSession, .logOutOtherSessions, .passkeys:
            nil
        }
    }
}
