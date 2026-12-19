/// What the profile stream sends: the profile, or a signal that the user's notifications changed (D22).
enum ProfileStreamEvent: Sendable, Equatable {
    case profile(Profile)
    case notificationsChanged
}
