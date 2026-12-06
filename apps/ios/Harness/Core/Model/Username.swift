import Foundation

/// A valid username: trimmed, lower-cased, 3 to 20 characters from a-z, 0-9, `-` and `_` (D8).
/// Same shape as the API's rule; the API keeps its own validation and the reserved names (D11).
struct Username: Sendable, Hashable {
    static let minimumLength = 3
    static let maximumLength = 20

    let rawValue: String

    init?(_ input: String) {
        let value = input.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard (Self.minimumLength...Self.maximumLength).contains(value.utf16.count),
              value.wholeMatch(of: /[a-z0-9_\-]+/) != nil
        else { return nil }
        self.rawValue = value
    }
}
