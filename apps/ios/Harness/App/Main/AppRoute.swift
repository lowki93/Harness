import SwiftRouting

/// Screens of the signed-in flow (D59).
enum AppRoute: Route {
    case home
    case profile
    case changePassword
    case changeEmail
    case confirmEmail
    case deleteUser
    case devices
    case security
    /// Root of the Activities tab.
    case activities
    /// Root of the Notifications tab.
    case notifications
    case notificationSettings

    var name: String {
        switch self {
        case .home: "home"
        case .profile: "profile"
        case .changePassword: "changePassword"
        case .changeEmail: "changeEmail"
        case .confirmEmail: "confirmEmail"
        case .deleteUser: "deleteUser"
        case .devices: "devices"
        case .security: "security"
        case .activities: "activities"
        case .notifications: "notifications"
        case .notificationSettings: "notificationSettings"
        }
    }
}
