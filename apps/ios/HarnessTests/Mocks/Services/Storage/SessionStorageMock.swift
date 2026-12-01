import Foundation
@testable import Harness

/// In-memory session storage that records how often it was cleared.
/// `holdsFirstLoad` suspends the first `load()` after it read the session, until `release()`, so a late load can be simulated.
actor SessionStorageMock: SessionStorage {
    private(set) var session: Session?
    private(set) var clearCount = 0
    private var currentGeneration = 0
    /// Yields once when the held load starts waiting.
    nonisolated let heldLoadStarted: AsyncStream<Void>
    private let saveError: (any Error)?
    private let loadError: (any Error)?
    private let holdsFirstLoad: Bool
    private let startedContinuation: AsyncStream<Void>.Continuation
    private var hasHeld = false
    private var heldContinuation: CheckedContinuation<Void, Never>?

    init(
        session: Session? = nil,
        saveError: (any Error)? = nil,
        loadError: (any Error)? = nil,
        holdsFirstLoad: Bool = false
    ) {
        (heldLoadStarted, startedContinuation) = AsyncStream.makeStream()
        self.session = session
        self.saveError = saveError
        self.loadError = loadError
        self.holdsFirstLoad = holdsFirstLoad
    }

    func load() async throws -> Session? {
        if let loadError { throw loadError }
        let snapshot = session
        if holdsFirstLoad, !hasHeld {
            hasHeld = true
            await withCheckedContinuation { continuation in
                heldContinuation = continuation
                startedContinuation.yield()
            }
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
    }

    func clear() async {
        currentGeneration += 1
        clearCount += 1
        session = nil
    }

    func generation() async -> Int {
        currentGeneration
    }

    func clear(ifGenerationIs generation: Int) async -> Bool {
        guard currentGeneration == generation else { return false }
        await clear()
        return true
    }

    /// Resumes the held load.
    func release() {
        heldContinuation?.resume()
        heldContinuation = nil
    }
}

enum SessionStorageMockError: Error {
    case unreadable
}
