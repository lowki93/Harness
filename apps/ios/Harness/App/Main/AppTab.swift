import SwiftRouting

/// The tabs of the signed-in flow, in the order the tab bar shows them (D26).
enum AppTab: TabRoute {
    case notifications
    case settings

    var name: String {
        switch self {
        case .notifications: "notifications"
        case .settings: "settings"
        }
    }
}
