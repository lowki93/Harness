import Foundation
@testable import Harness

/// Replays one stream and records the calls, so the repository is tested without a network.
actor EventNetworkServiceMock: EventNetworkService {
    enum Call: Equatable {
        case profileEvents
    }

    private(set) var calls: [Call] = []
    private let eventsError: AuthError?
    private let events: AsyncThrowingStream<ProfileStreamEvent, any Error>
    private let eventsContinuation: AsyncThrowingStream<ProfileStreamEvent, any Error>.Continuation

    init(eventsError: AuthError? = nil) {
        (events, eventsContinuation) = AsyncThrowingStream.makeStream()
        self.eventsError = eventsError
    }

    /// One stream for the whole mock: `emit` feeds it, `finishEvents` ends it. `eventsError` fails the call itself.
    func profileEvents() async throws(AuthError) -> AsyncThrowingStream<ProfileStreamEvent, any Error> {
        calls.append(.profileEvents)
        if let eventsError { throw eventsError }
        return events
    }

    /// Sends a profile event down the stream.
    func emit(_ profile: Profile) {
        eventsContinuation.yield(.profile(profile))
    }

    /// Sends a notifications signal down the stream.
    func emitNotificationsChanged() {
        eventsContinuation.yield(.notificationsChanged)
    }

    /// Ends the stream, as a server close would, or fails it like a lost connection.
    func finishEvents(throwing error: AuthError? = nil) {
        eventsContinuation.finish(throwing: error)
    }
}
