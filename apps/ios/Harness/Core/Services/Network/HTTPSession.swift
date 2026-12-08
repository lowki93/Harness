import Foundation

/// Seam over `URLSession` so the API client can be tested without real requests.
protocol HTTPSession: Sendable {
    func data(for request: URLRequest) async throws -> (Data, URLResponse)
    /// The response head, then the body line by line as it arrives, for a stream that stays open (D26).
    /// Empty lines are dropped. Cancelling the iteration, or the task reading it, closes the connection.
    func lines(for request: URLRequest) async throws -> (AsyncThrowingStream<String, any Error>, URLResponse)
}

/// `URLSession.data(for:delegate:)` has a default delegate argument, so it cannot satisfy the protocol itself.
extension URLSession: HTTPSession {
    func data(for request: URLRequest) async throws -> (Data, URLResponse) {
        try await data(for: request, delegate: nil)
    }

    func lines(for request: URLRequest) async throws -> (AsyncThrowingStream<String, any Error>, URLResponse) {
        let (bytes, response) = try await bytes(for: request, delegate: nil)
        let stream = AsyncThrowingStream<String, any Error> { continuation in
            let task = Task {
                do {
                    for try await line in bytes.lines { continuation.yield(line) }
                    continuation.finish()
                } catch {
                    continuation.finish(throwing: error)
                }
            }
            continuation.onTermination = { _ in task.cancel() }
        }
        return (stream, response)
    }
}
