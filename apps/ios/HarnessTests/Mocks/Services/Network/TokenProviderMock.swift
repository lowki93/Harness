import Foundation
@testable import Harness

/// Replays a fixed token, or a failure, so the API client is tested without a Keychain.
struct TokenProviderMock: TokenProvider {
    let result: Result<String?, any Error>

    init(token: String? = nil) {
        result = .success(token)
    }

    init(error: any Error) {
        result = .failure(error)
    }

    func token() async throws -> String? {
        try result.get()
    }
}
