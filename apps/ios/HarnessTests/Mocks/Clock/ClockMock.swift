import Foundation
import Synchronization

/// A clock that only moves when the test calls `advance(by:)`, so countdowns run without waiting.
/// `sleeperStarted` yields once each time a `sleep` starts waiting, so a test advances only after the code under test is suspended.
final class ClockMock: Clock, Sendable {
    struct Instant: InstantProtocol {
        var offset: Duration

        func advanced(by duration: Duration) -> Instant {
            Instant(offset: offset + duration)
        }

        func duration(to other: Instant) -> Duration {
            other.offset - offset
        }

        static func < (lhs: Instant, rhs: Instant) -> Bool {
            lhs.offset < rhs.offset
        }
    }

    private struct Sleeper {
        let id: Int
        let deadline: Instant
        let continuation: CheckedContinuation<Void, any Error>
    }

    private struct State {
        var now = Instant(offset: .zero)
        var nextID = 0
        var sleepers: [Sleeper] = []
    }

    nonisolated let sleeperStarted: AsyncStream<Void>
    private let startedContinuation: AsyncStream<Void>.Continuation
    private let state = Mutex(State())

    init() {
        (sleeperStarted, startedContinuation) = AsyncStream.makeStream()
    }

    var now: Instant { state.withLock { $0.now } }

    var minimumResolution: Duration { .zero }

    func sleep(until deadline: Instant, tolerance: Duration?) async throws {
        let id = state.withLock { state in
            state.nextID += 1
            return state.nextID
        }
        try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, any Error>) in
                let isDue = state.withLock { state in
                    guard deadline > state.now else { return true }
                    state.sleepers.append(Sleeper(id: id, deadline: deadline, continuation: continuation))
                    return false
                }
                if isDue {
                    continuation.resume()
                } else if Task.isCancelled {
                    cancel(id)
                } else {
                    startedContinuation.yield()
                }
            }
        } onCancel: {
            cancel(id)
        }
    }

    /// Moves time forward and wakes the sleepers whose deadline has passed, earliest first.
    func advance(by duration: Duration) {
        let due = state.withLock { state in
            state.now = state.now.advanced(by: duration)
            let due = state.sleepers.filter { $0.deadline <= state.now }.sorted { $0.deadline < $1.deadline }
            state.sleepers.removeAll { sleeper in due.contains { $0.id == sleeper.id } }
            return due
        }
        for sleeper in due {
            sleeper.continuation.resume()
        }
    }
}

private extension ClockMock {
    func cancel(_ id: Int) {
        let sleeper = state.withLock { state in
            state.sleepers.firstIndex { $0.id == id }.map { state.sleepers.remove(at: $0) }
        }
        sleeper?.continuation.resume(throwing: CancellationError())
    }
}
