import Foundation

/// Failures of the request layer. Decoding errors belong to the network services, not here.
enum APIError: Error, Equatable {
    case invalidURL
    case invalidResponse
    /// A non-2xx answer; `code` is the API error code decoded from the body, nil when the body has none.
    case httpStatus(Int, code: String?)
    case transport(URLError)
}
