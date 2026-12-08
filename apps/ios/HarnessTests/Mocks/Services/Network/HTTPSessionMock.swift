import Foundation
@testable import Harness

/// Records every request and replays a fixed `Result`, so the API client is tested without a network.
actor HTTPSessionMock: HTTPSession {
    private(set) var requests: [URLRequest] = []
    private(set) var linesRequests: [URLRequest] = []
    private let result: Result<(Data, URLResponse), any Error>

    init(result: Result<(Data, URLResponse), any Error>) {
        self.result = result
    }

    init(statusCode: Int, body: Data = Data(), url: URL = URL(string: "http://localhost:3000")!) {
        let response = HTTPURLResponse(url: url, statusCode: statusCode, httpVersion: nil, headerFields: nil)!
        self.init(result: .success((body, response)))
    }

    func data(for request: URLRequest) async throws -> (Data, URLResponse) {
        requests.append(request)
        return try result.get()
    }

    /// Replays the body of the fixed result as lines, empty ones dropped like `AsyncBytes.lines` does.
    func lines(for request: URLRequest) async throws -> (AsyncThrowingStream<String, any Error>, URLResponse) {
        linesRequests.append(request)
        let (data, response) = try result.get()
        let lines = String(decoding: data, as: UTF8.self).split(separator: "\n").map(String.init)
        return (AsyncThrowingStream { continuation in
            for line in lines { continuation.yield(line) }
            continuation.finish()
        }, response)
    }
}
