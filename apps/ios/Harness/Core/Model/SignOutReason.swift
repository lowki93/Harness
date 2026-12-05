/// Why the app ended the session by itself, shown once on Log in (D58).
enum SignOutReason: Sendable, Equatable {
    case sessionExpired
    /// The user deleted their account from this device.
    case userDeleted
}
