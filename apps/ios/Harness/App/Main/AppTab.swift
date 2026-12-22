import SwiftRouting

/// The tabs of the signed-in flow, in the order the tab bar shows them: Activities first, though the app opens on Settings (D3, D26).
enum AppTab: TabRoute, CaseIterable {
    case activities
    case notifications
    case settings

    var name: String {
        switch self {
        case .activities: "activities"
        case .notifications: "notifications"
        case .settings: "settings"
        }
    }
}
