import Foundation

/// The `/v1/notifications` routes. The client adds the Bearer token (D48).
enum NotificationEndpoint: Endpoint, Equatable {
    case list
    case markAllRead
    case settings
    case updateSettings(NotificationSettings)

    var path: String {
        switch self {
        case .list: "/v1/notifications"
        case .markAllRead: "/v1/notifications/read"
        case .settings, .updateSettings: "/v1/notifications/settings"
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
