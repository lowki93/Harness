import Foundation
@testable import Harness

/// Records every endpoint and replays a fixed `Result`, so network services are tested without a network.
actor APIClientMock: APIClient {
    private(set) var endpoints: [any Endpoint] = []
    private let result: Result<Data, APIError>

    init(result: Result<Data, APIError>) {
        self.result = result
    }

    func send(_ endpoint: some Endpoint) async throws(APIError) -> Data {
        endpoints.append(endpoint)
        return try result.get()
    }
}
