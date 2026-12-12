/// Why the app ended the session by itself, shown once on Log in (D58).
enum SignOutReason: Sendable, Equatable {
    case sessionExpired
    /// The user deleted their account from this device.
    case userDeleted
    /// A code link opened with no flow of its kind pending here: open it where the code was asked for, or type the code (D9).
    case codeLinkNotUsed
}
