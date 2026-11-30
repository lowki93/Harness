import Foundation
@testable import Harness

/// In-memory session storage that records how often it was cleared.
actor SessionStorageMock: SessionStorage {
    private(set) var session: Session?
    private(set) var clearCount = 0
    private let saveError: (any Error)?

    init(session: Session? = nil, saveError: (any Error)? = nil) {
        self.session = session
        self.saveError = saveError
    }

    func load() async -> Session? {
        session
    }

    func save(_ session: Session) async throws {
        if let saveError { throw saveError }
        self.session = session
    }

    func clear() async {
        clearCount += 1
        session = nil
    }
}
