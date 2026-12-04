import Foundation
@testable import Harness

/// Records every endpoint and replays a fixed `Result` with a fixed status, so network services are tested without a network.
actor APIClientMock: APIClient {
    private(set) var endpoints: [any Endpoint] = []
    private let result: Result<Data, APIError>
    private let statusCode: Int

    init(result: Result<Data, APIError>, statusCode: Int = 200) {
        self.result = result
        self.statusCode = statusCode
    }

    func response(for endpoint: some Endpoint) async throws(APIError) -> APIResponse {
        endpoints.append(endpoint)
        return APIResponse(data: try result.get(), statusCode: statusCode)
    }
}
