import Foundation
@testable import Harness

/// Replays a fixed token, or a failure, and counts the reads, so the API client is tested without a Keychain.
actor TokenProviderMock: TokenProvider {
    private(set) var readCount = 0
    private let result: Result<String?, any Error>

    init(token: String? = nil) {
        result = .success(token)
    }

    init(error: any Error) {
        result = .failure(error)
    }

    func token() async throws -> String? {
        readCount += 1
        return try result.get()
    }
}
