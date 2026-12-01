/// Why the app ended the session by itself, shown once on Log in (D58).
enum SignOutReason: Sendable, Equatable {
    case sessionExpired
}
