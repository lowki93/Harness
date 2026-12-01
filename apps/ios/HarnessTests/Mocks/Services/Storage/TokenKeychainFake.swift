import Foundation
import Synchronization
@testable import Harness

/// In-memory keychain whose read or removal can be made to fail, since the real one cannot be forced to throw on the simulator.
final class TokenKeychainFake: TokenKeychain, Sendable {
    private struct State {
        var token: String?
        var removeCount = 0
    }

    private let state: Mutex<State>
    private let readError: (any Error)?
    private let removeError: (any Error)?

    init(token: String? = nil, readError: (any Error)? = nil, removeError: (any Error)? = nil) {
        state = Mutex(State(token: token))
        self.readError = readError
        self.removeError = removeError
    }

    var removeCount: Int {
        state.withLock { $0.removeCount }
    }

    func token() throws -> String? {
        if let readError { throw readError }
        return state.withLock { $0.token }
    }

    func setToken(_ token: String) throws {
        state.withLock { $0.token = token }
    }

    func removeToken() throws {
        if let removeError { throw removeError }
        state.withLock {
            $0.removeCount += 1
            $0.token = nil
        }
    }
}
