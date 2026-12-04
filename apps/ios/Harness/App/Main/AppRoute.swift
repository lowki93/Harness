import SwiftRouting

/// Screens of the signed-in flow (D59).
enum AppRoute: Route {
    case home
    case changePassword
    case changeEmail
    case confirmEmail

    var name: String {
        switch self {
        case .home: "home"
        case .changePassword: "changePassword"
        case .changeEmail: "changeEmail"
        case .confirmEmail: "confirmEmail"
        }
    }
}
