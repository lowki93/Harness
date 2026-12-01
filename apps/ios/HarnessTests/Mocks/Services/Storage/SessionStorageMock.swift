import Foundation
@testable import Harness

/// In-memory session storage that records how often it was cleared.
/// A held call suspends until `release()`: `.firstLoad` after the first `load()` read the session, so a late load can be simulated;
/// `.clear` after a clear published signed out, so a subscriber can act before the clear returns.
actor SessionStorageMock: SessionStorage {
    enum Held {
        case firstLoad
        case clear
    }

    private(set) var session: Session?
    private(set) var clearCount = 0
    private var currentGeneration = 0
    /// Yields once each time a held call starts waiting.
    nonisolated let heldCallStarted: AsyncStream<Void>
    private let saveError: (any Error)?
    private let loadError: (any Error)?
    private let held: Held?
    private let startedContinuation: AsyncStream<Void>.Continuation
    private var hasHeld = false
    private var heldContinuation: CheckedContinuation<Void, Never>?
    private var subscribers: [UUID: AsyncStream<SessionState>.Continuation] = [:]

    init(
        session: Session? = nil,
        saveError: (any Error)? = nil,
        loadError: (any Error)? = nil,
        holds held: Held? = nil
    ) {
        (heldCallStarted, startedContinuation) = AsyncStream.makeStream()
        self.session = session
        self.saveError = saveError
        self.loadError = loadError
        self.held = held
    }

    func load() async throws -> Session? {
        if let loadError { throw loadError }
        let snapshot = session
        if held == .firstLoad, !hasHeld {
            hasHeld = true
            await hold()
        }
        return snapshot
    }

    func storedEmail() async -> String? {
        session?.email
    }

    func save(_ session: Session) async throws {
        currentGeneration += 1
        if let saveError { throw saveError }
        self.session = session
        publish(.signedIn(User(email: session.email)))
    }

    func clear() async {
        currentGeneration += 1
        clearCount += 1
        session = nil
        publish(.signedOut)
        if held == .clear { await hold() }
    }

    func states() async -> AsyncStream<SessionState> {
        let (stream, continuation) = AsyncStream.makeStream(of: SessionState.self)
        continuation.yield(session.map { .signedIn(User(email: $0.email)) } ?? .signedOut)
        subscribers[UUID()] = continuation
        return stream
    }

    func generation() async -> Int {
        currentGeneration
    }

    func clear(ifGenerationIs generation: Int) async -> Bool {
        guard currentGeneration == generation else { return false }
        await clear()
        return true
    }

    func save(_ session: Session, ifGenerationIs generation: Int) async throws -> Bool {
        guard currentGeneration == generation else { return false }
        try await save(session)
        return true
    }

    /// Resumes the held load.
    func release() {
        heldContinuation?.resume()
        heldContinuation = nil
    }
}

private extension SessionStorageMock {
    func hold() async {
        await withCheckedContinuation { continuation in
            heldContinuation = continuation
            startedContinuation.yield()
        }
    }

    func publish(_ state: SessionState) {
        for continuation in subscribers.values { continuation.yield(state) }
    }
}

enum SessionStorageMockError: Error {
    case unreadable
}
