import Foundation

/// Supplies the Bearer token the client adds to authenticated endpoints (D48).
protocol TokenProvider: Sendable {
    /// `nil` when there is no session; throws when the token cannot be read.
    func token() async throws -> String?
}
