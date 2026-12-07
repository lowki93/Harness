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
        }
    }
}
