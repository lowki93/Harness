import Foundation
@testable import Harness

/// Records every endpoint and replays a fixed `Result` with a fixed status, so network services are tested without a network.
actor APIClientMock: APIClient {
    private(set) var endpoints: [any Endpoint] = []
    private let result: Result<Data, APIError>
    private let statusCode: Int
    private let lines: [String]
    private let linesError: (any Error)?

    /// `lines` is what `lines(for:)` streams on success, then it ends, or fails with `linesError` when set.
    init(result: Result<Data, APIError>, statusCode: Int = 200, lines: [String] = [], linesError: (any Error)? = nil) {
        self.result = result
        self.statusCode = statusCode
        self.lines = lines
        self.linesError = linesError
    }

    func response(for endpoint: some Endpoint) async throws(APIError) -> APIResponse {
        endpoints.append(endpoint)
        return APIResponse(data: try result.get(), statusCode: statusCode)
    }

    func lines(for endpoint: some Endpoint) async throws(APIError) -> AsyncThrowingStream<String, any Error> {
        endpoints.append(endpoint)
        _ = try result.get()
        let lines = lines
        let error = linesError
        return AsyncThrowingStream { continuation in
            for line in lines { continuation.yield(line) }
            continuation.finish(throwing: error)
        }
    }
}
