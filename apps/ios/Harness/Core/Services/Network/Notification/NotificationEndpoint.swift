import Foundation

/// The notification routes under `/v1/users/me`. The client adds the Bearer token (D48).
enum NotificationEndpoint: Endpoint, Equatable {
    case list
    case markAllRead
    case settings
    case updateSettings(NotificationSettings)

    var path: String {
        switch self {
        case .list: "/v1/users/me/notifications"
        case .markAllRead: "/v1/users/me/notifications/read"
        case .settings, .updateSettings: "/v1/users/me/notification-settings"
        }
    }

    var method: HTTPMethod {
        switch self {
        case .list, .settings: .get
        case .markAllRead: .post
        case .updateSettings: .put
        }
    }

    var body: Data? {
        switch self {
        case .updateSettings(let settings):
            try? JSONEncoder().encode(NotificationSettingsAPIModel(settings))
        case .list, .markAllRead, .settings:
            nil
        }
    }
}
