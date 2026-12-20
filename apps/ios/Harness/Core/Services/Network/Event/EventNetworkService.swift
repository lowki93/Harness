import Foundation

/// Reports failures as `AuthError`; a rejected token means the session is over (D56).
protocol EventNetworkService: Sendable {
    /// `200`: the current profile first, then one profile per change and a signal whenever the user's notifications change,
    /// until the stream ends (server close, lifetime or connection lost). Events it does not know are skipped.
    /// The stream fails with an `AuthError`: `.transport` when the connection drops, `.unexpected` on an event that does not decode.
    func profileEvents() async throws(AuthError) -> AsyncThrowingStream<ProfileStreamEvent, any Error>
}

struct DefaultEventNetworkService: EventNetworkService {
    private let apiClient: any APIClient
    private let decoder: JSONDecoder

    init(apiClient: any APIClient, decoder: JSONDecoder) {
        self.apiClient = apiClient
        self.decoder = decoder
    }

    func profileEvents() async throws(AuthError) -> AsyncThrowingStream<ProfileStreamEvent, any Error> {
        let lines: AsyncThrowingStream<String, any Error>
        do {
            lines = try await apiClient.lines(for: EventEndpoint.profileEvents)
        } catch {
            throw AuthError(sessionError: error)
        }
        let decoder = decoder
        return AsyncThrowingStream { continuation in
            let task = Task {
                var parser = ServerSentEventParser()
                do {
                    for try await line in lines {
                        guard let event = parser.feed(line) else { continue }
                        switch event.name {
                        case "profile":
                            continuation.yield(.profile(try decoder.decode(ProfileAPIModel.self, from: Data(event.data.utf8)).toModel()))
                        case "notifications":
                            continuation.yield(.notificationsChanged)
                        default:
                            continue
                        }
                    }
                    continuation.finish()
                } catch let error as AuthError {
                    continuation.finish(throwing: error)
                } catch is URLError {
                    continuation.finish(throwing: AuthError.transport)
                } catch is CancellationError {
                    continuation.finish()
                } catch {
                    continuation.finish(throwing: AuthError.unexpected)
                }
            }
            continuation.onTermination = { _ in task.cancel() }
        }
    }
}
