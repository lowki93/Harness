import Foundation

/// `MeResponse` of `GET /v1/users/me`, and `CurrentUserResponse` of `POST /v1/users/me/email/verify`.
struct UserAPIModel: Decodable, Sendable {
    let email: String
}

extension UserAPIModel: ModelConvertible {
    func toModel() throws -> User {
        User(email: email)
    }
}

/// `CurrentUserResponse` of `GET /v1/users/me` and `PUT /v1/users/me/profile`.
struct ProfileAPIModel: Decodable, Sendable {
    let email: String
    let username: String?
    let fullName: String?
    let avatarUrl: String?
}

extension ProfileAPIModel: ModelConvertible {
    func toModel() throws -> Profile {
        Profile(email: email, username: username, fullName: fullName, avatarURL: avatarUrl.flatMap { URL(string: $0) })
    }
}

/// `UpdateProfileRequest`: both fields are always sent, `null` clears one (AC6, AC10).
struct UpdateProfileRequestAPIModel: Encodable, Sendable {
    let username: String?
    let fullName: String?

    func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(username, forKey: .username)
        try container.encode(fullName, forKey: .fullName)
    }

    private enum CodingKeys: String, CodingKey { case username, fullName }
}

/// `AvatarUploadRequest`: the type and size of the bytes about to be sent to storage.
struct AvatarUploadRequestAPIModel: Encodable, Sendable {
    let contentType: String
    let contentLength: Int
}

/// `AvatarUploadResponse`. `expiresAt` is not read: the upload starts right away.
struct AvatarUploadAPIModel: Decodable, Sendable {
    let uploadUrl: String
    let key: String
}

extension AvatarUploadAPIModel: ModelConvertible {
    func toModel() throws -> AvatarUpload {
        guard let url = URL(string: uploadUrl), url.scheme != nil else { throw URLError(.badURL) }
        return AvatarUpload(uploadURL: url, key: key)
    }
}

/// `ConfirmAvatarRequest`.
struct ConfirmAvatarRequestAPIModel: Encodable, Sendable {
    let key: String
}

/// `ChangePasswordRequest`. Never printed: both values are passwords.
struct ChangePasswordRequestAPIModel: Encodable, Sendable {
    let currentPassword: String
    let newPassword: String
}

/// `DeleteUserRequest`. Never printed: the value is a password.
struct DeleteUserRequestAPIModel: Encodable, Sendable {
    let currentPassword: String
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
