import Foundation

/// What happened to the account; one case per `NotificationType` of the API.
enum NotificationKind: Sendable, Hashable, CaseIterable {
    case newSignIn
    case deviceLoggedOut
}

/// One entry of the Notifications list.
struct NotificationItem: Sendable, Hashable, Identifiable {
    let id: String
    let kind: NotificationKind
    /// New sign-in: the new session; logged out: the Device that was logged out. `nil` for an unlabelled session.
    let deviceLabel: String?
    /// Logged out: the Device that did it. `nil` for a new sign-in.
    let actorDeviceLabel: String?
    let createdAt: Date
    /// `false` marks the notification as new.
    let isRead: Bool
}

/// The newest notifications (at most 50) and how many are unread in all, not only among those listed.
struct NotificationList: Sendable, Hashable {
    let items: [NotificationItem]
    let unreadCount: Int
}
