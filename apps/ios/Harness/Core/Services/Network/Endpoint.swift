import Foundation

/// Describes one API call. Declare one enum per resource that conforms to it.
protocol Endpoint: Sendable {
    var path: String { get }
    var method: HTTPMethod { get }
    var queryItems: [URLQueryItem] { get }
    var headers: [String: String] { get }
    /// JSON body, already encoded. The client adds the `Content-Type` header when it is set.
    var body: Data? { get }
    /// Whether the client sets `Authorization: Bearer <token>` (D48). Authenticated by default.
    var requiresAuthentication: Bool { get }
}

extension Endpoint {
    var method: HTTPMethod { .get }
    var queryItems: [URLQueryItem] { [] }
    var headers: [String: String] { [:] }
    var body: Data? { nil }
    var requiresAuthentication: Bool { true }
}
