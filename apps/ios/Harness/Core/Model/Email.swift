import Foundation

/// A valid email address: trimmed, lower-cased, at most 254 characters, shaped `local@domain.tld`.
/// Same shape as the API's sign-up rule (zod 4 `email`, ASCII only); the API keeps its own validation (D50, D51).
struct Email: Sendable, Hashable {
    static let maximumLength = 254

    let rawValue: String

    init?(_ input: String) {
        let value = input.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard value.utf16.count <= Self.maximumLength,
              value.wholeMatch(of: /(?:[a-z0-9_'+\-]+\.)*[a-z0-9_'+\-]*[a-z0-9_+\-]@(?:[a-z0-9][a-z0-9\-]*\.)+[a-z]{2,}/) != nil
        else { return nil }
        self.rawValue = value
    }
}
