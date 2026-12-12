/// What the last account change came to, shown once on the signed-in screen (D27).
enum ChangeStatus: Sendable, Equatable {
    case passwordChanged
    case emailChanged
    /// A code link opened with no flow of its kind pending here: open it where the code was asked for, or type the code (D9).
    case codeLinkNotUsed
}
