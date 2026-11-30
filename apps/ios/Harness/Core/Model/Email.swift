import Foundation

/// A valid email address: trimmed, lower-cased, at most 254 characters, shaped `local@domain.tld`.
/// The check is no stricter than the API's, which keeps its own validation (D50).
struct Email: Sendable, Hashable {
    static let maximumLength = 254

    let rawValue: String

    init?(_ input: String) {
        let value = input.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard value.utf16.count <= Self.maximumLength,
              value.wholeMatch(of: /[^\s@]+@[^\s@]+\.[^\s@]+/) != nil
        else { return nil }
        self.rawValue = value
    }
}
