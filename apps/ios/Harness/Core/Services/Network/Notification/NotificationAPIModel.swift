import Foundation

/// `NotificationList` of `GET /v1/users/me/notifications`: at most 50 items, newest first.
struct NotificationListAPIModel: Decodable, Sendable {
    let items: [NotificationAPIModel]
    let unreadCount: Int
}

extension NotificationListAPIModel: ModelConvertible {
    /// An item of a type this app does not know is dropped, so a newer API never breaks the list.
    func toModel() throws -> NotificationList {
        NotificationList(items: try items.toDomainModel(.dropFailingElements), unreadCount: unreadCount)
    }
}

/// One `Notification`. The date stays text here: the API sends ISO 8601, with or without fractional seconds.
struct NotificationAPIModel: Decodable, Sendable {
    let id: String
    let type: String
    let deviceLabel: String?
    let actorDeviceLabel: String?
    let createdAt: String
    let read: Bool
}

extension NotificationAPIModel: ModelConvertible {
    func toModel() throws -> NotificationItem {
        NotificationItem(
            id: id,
            kind: try kind(),
            deviceLabel: deviceLabel,
            actorDeviceLabel: actorDeviceLabel,
            createdAt: try Self.date(createdAt),
            isRead: read
        )
    }
}

private extension NotificationAPIModel {
    func kind() throws -> NotificationKind {
        switch type {
        case "new_sign_in": .newSignIn
        case "device_logged_out": .deviceLoggedOut
        default: throw URLError(.cannotParseResponse)
        }
    }

    static func date(_ text: String) throws -> Date {
        if let date = try? Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(text) { return date }
        return try Date.ISO8601FormatStyle().parse(text)
    }
}

/// `ChannelSwitches`.
struct ChannelSwitchesAPIModel: Codable, Sendable {
    let email: Bool
    let push: Bool
}

/// `NotificationSettings`, the response of `GET` and `PUT /v1/users/me/notification-settings` and the body of the `PUT`.
struct NotificationSettingsAPIModel: Codable, Sendable {
    let newSignIn: ChannelSwitchesAPIModel
    let deviceLoggedOut: ChannelSwitchesAPIModel

    init(_ settings: NotificationSettings) {
        newSignIn = ChannelSwitchesAPIModel(email: settings.newSignIn.email, push: settings.newSignIn.push)
        deviceLoggedOut = ChannelSwitchesAPIModel(email: settings.deviceLoggedOut.email, push: settings.deviceLoggedOut.push)
    }
}

extension NotificationSettingsAPIModel: ModelConvertible {
    func toModel() throws -> NotificationSettings {
        NotificationSettings(
            newSignIn: ChannelSwitches(email: newSignIn.email, push: newSignIn.push),
            deviceLoggedOut: ChannelSwitches(email: deviceLoggedOut.email, push: deviceLoggedOut.push)
        )
    }
}
