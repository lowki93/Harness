/// `MeResponse` of `GET /v1/users/me`, and `CurrentUserResponse` of `POST /v1/users/me/email/verify`.
struct UserAPIModel: Decodable, Sendable {
    let email: String
}

extension UserAPIModel: ModelConvertible {
    func toModel() throws -> User {
        User(email: email)
    }
}

/// `ChangePasswordRequest`. Never printed: both values are passwords.
struct ChangePasswordRequestAPIModel: Encodable, Sendable {
    let currentPassword: String
    let newPassword: String
}

/// `ChangeEmailRequest`.
struct ChangeEmailRequestAPIModel: Encodable, Sendable {
    let newEmail: String
    let currentPassword: String
}

/// `ConfirmEmailChangeRequest`.
struct ConfirmEmailChangeRequestAPIModel: Encodable, Sendable {
    let code: String
}
