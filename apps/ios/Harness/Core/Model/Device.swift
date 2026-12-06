import Foundation

/// One place the user is signed in: a session of the account, shown on the Devices screen.
struct Device: Sendable, Hashable, Identifiable {
    let id: String
    /// "Chrome on macOS"; `nil` for a session opened before labels were recorded.
    let label: String?
    let signedInAt: Date
    let lastActiveAt: Date
    /// The session of this app: it comes first and has no Log out button.
    let isCurrent: Bool
}
