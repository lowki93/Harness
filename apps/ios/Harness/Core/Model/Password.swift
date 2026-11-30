/// A password that passed the rule of the screen that built it. Never trimmed.
/// Lengths count UTF-16 code units, like the API (JS string length).
struct Password: Sendable, Hashable {
    /// The sign-up rule, in one place (D50).
    static let minimumLength = 8
    static let maximumLength = 128

    let rawValue: String

    /// Sign up: `minimumLength` to `maximumLength`.
    init?(new input: String) {
        guard (Self.minimumLength...Self.maximumLength).contains(input.utf16.count) else { return nil }
        self.rawValue = input
    }

    /// Log in: 1 to `maximumLength`, so log in never reveals the sign-up rule (D32).
    init?(existing input: String) {
        guard (1...Self.maximumLength).contains(input.utf16.count) else { return nil }
        self.rawValue = input
    }
}
