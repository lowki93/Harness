import Foundation
@testable import Harness

/// In-memory keychain whose read can be made to fail, since the real one cannot be forced to throw on the simulator.
final class TokenKeychainFake: TokenKeychain, @unchecked Sendable {
    // Safety: every access goes through `lock`.
    private let lock = NSLock()
    private var storedToken: String?
    private var readError: (any Error)?
    private(set) var removeCount = 0

    init(token: String? = nil, readError: (any Error)? = nil) {
        storedToken = token
        self.readError = readError
    }

    func token() throws -> String? {
        try lock.withLock {
            if let readError { throw readError }
            return storedToken
        }
    }

    func setToken(_ token: String) throws {
        lock.withLock { storedToken = token }
    }

    func removeToken() throws {
        lock.withLock {
            removeCount += 1
            storedToken = nil
        }
    }
}
