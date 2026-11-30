/// A new password that passed the sign-up rule. Used by sign up only: log in sends a plain String (D51). Never trimmed.
/// Lengths count UTF-16 code units, like the API (JS string length).
struct Password: Sendable, Hashable {
    /// The sign-up rule, in one place (D51).
    static let minimumLength = 8
    static let maximumLength = 128

    let rawValue: String

    /// Sign up: `minimumLength` to `maximumLength`.
    init?(new input: String) {
        guard (Self.minimumLength...Self.maximumLength).contains(input.utf16.count) else { return nil }
        self.rawValue = input
    }
}

/// Never prints the value, so a log or a debugger cannot leak it.
extension Password: CustomStringConvertible, CustomDebugStringConvertible {
    var description: String { "Password(redacted)" }
    var debugDescription: String { description }
}
