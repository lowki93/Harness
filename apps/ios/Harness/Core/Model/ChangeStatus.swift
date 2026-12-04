/// What the last account change came to, shown once on the signed-in screen (D27).
enum ChangeStatus: Sendable, Equatable {
    case passwordChanged
    case emailChanged
}
