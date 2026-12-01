import SwiftRouting

/// Screens of the signed-in flow (D59).
enum AppRoute: Route {
    case home

    var name: String {
        switch self {
        case .home: "home"
        }
    }
}
