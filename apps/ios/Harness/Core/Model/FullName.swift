import Foundation

/// A valid full name: free text, trimmed, 1 to 50 characters (D9). Counted in Unicode scalars, like the API.
struct FullName: Sendable, Hashable {
    static let maximumLength = 50

    let rawValue: String

    init?(_ input: String) {
        let value = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard (1...Self.maximumLength).contains(value.unicodeScalars.count) else { return nil }
        self.rawValue = value
    }
}
