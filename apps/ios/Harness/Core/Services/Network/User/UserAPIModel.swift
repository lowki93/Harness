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

/// `SessionListResponse` of `GET /v1/users/me/sessions`: current device first.
struct SessionsResponseAPIModel: Decodable, Sendable {
    let sessions: [DeviceAPIModel]
}

extension SessionsResponseAPIModel: ModelConvertible {
    func toModel() throws -> [Device] {
        try sessions.toDomainModel(.allElements)
    }
}

/// One `SessionSummary`. Dates stay text here: the API sends ISO 8601, with or without fractional seconds.
struct DeviceAPIModel: Decodable, Sendable {
    let id: String
    let label: String?
    let signedInAt: String
    let lastActiveAt: String
    let current: Bool
}

extension DeviceAPIModel: ModelConvertible {
    func toModel() throws -> Device {
        Device(id: id, label: label, signedInAt: try Self.date(signedInAt), lastActiveAt: try Self.date(lastActiveAt), isCurrent: current)
    }
}

private extension DeviceAPIModel {
    static func date(_ text: String) throws -> Date {
        if let date = try? Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(text) { return date }
        return try Date.ISO8601FormatStyle().parse(text)
    }
}
