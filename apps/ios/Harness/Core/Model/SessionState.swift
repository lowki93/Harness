/// Whether a user is signed in on this device (D59).
enum SessionState: Sendable, Equatable {
    case signedOut
    case signedIn(User)
}
