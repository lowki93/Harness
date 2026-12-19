/// Why the app ended the session by itself, shown once on Log in (D58).
enum SignOutReason: Sendable, Equatable {
    case sessionExpired
    /// The user deleted their account from this device.
    case userDeleted
    /// A code link opened with no flow of its kind pending here: open it where the code was asked for, or type the code (D9).
    case codeLinkNotUsed
    /// A reset for a user with two-factor changed the password and signed nobody in: log in with the new one.
    case passwordReset
    /// The second-factor step is over (past its 5 minutes, or too many wrong codes): enter the password again.
    case secondFactorExpired
}
