import Foundation
@testable import Harness

/// Records the calls; a test publishes the outcome itself with `emit(_:)`, as the real repository does when a return is judged,
/// and ends the stream with `finish()`, so an observer returns without being cancelled.
/// `start` answers the URL it received with `state=<state>` added.
actor StravaAuthorizationRepositoryMock: StravaAuthorizationRepository {
    enum Call: Equatable {
        case start(user: User, authorizeUrl: URL)
        case handle(StravaReturn)
        case discardOutcome
    }

    private(set) var calls: [Call] = []
    private let state: String
    private let stream: AsyncStream<StravaAuthorizationOutcome>
    private let continuation: AsyncStream<StravaAuthorizationOutcome>.Continuation

    init(state: String = "state-1") {
        self.state = state
        (stream, continuation) = AsyncStream.makeStream()
    }

    func start(user: User, authorizeUrl: URL) async -> URL {
        calls.append(.start(user: user, authorizeUrl: authorizeUrl))
        return URL(string: "\(authorizeUrl.absoluteString)&state=\(state)")!
    }

    func handle(_ stravaReturn: StravaReturn) async {
        calls.append(.handle(stravaReturn))
    }

    func outcomes() async -> AsyncStream<StravaAuthorizationOutcome> {
        stream
    }

    func discardOutcome() async {
        calls.append(.discardOutcome)
    }

    func emit(_ outcome: StravaAuthorizationOutcome) {
        continuation.yield(outcome)
    }

    func finish() {
        continuation.finish()
    }
}
