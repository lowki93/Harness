import Foundation
@testable import Harness

/// Records every endpoint and replays a fixed `Result`, so network services are tested without a network.
actor APIClientMock: APIClient {
    private(set) var endpoints: [AuthEndpoint] = []
    private(set) var userEndpoints: [UserEndpoint] = []
    private let result: Result<Data, APIError>

    init(result: Result<Data, APIError>) {
        self.result = result
    }

    func send(_ endpoint: some Endpoint) async throws(APIError) -> Data {
        if let endpoint = endpoint as? AuthEndpoint {
            endpoints.append(endpoint)
        }
        if let endpoint = endpoint as? UserEndpoint {
            userEndpoints.append(endpoint)
        }
        return try result.get()
    }
}
