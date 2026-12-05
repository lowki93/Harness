import Foundation
@testable import Harness

/// Holds the active environment and records the selections, so view models are tested without a repository.
actor EnvironmentRepositoryMock: EnvironmentRepository {
    private(set) var selections: [APIEnvironment] = []
    private var environment: APIEnvironment

    init(environment: APIEnvironment = .staging) {
        self.environment = environment
    }

    func current() async -> APIEnvironment {
        environment
    }

    func select(_ environment: APIEnvironment) async {
        selections.append(environment)
        self.environment = environment
    }

    func states() async -> AsyncStream<APIEnvironment> {
        AsyncStream { continuation in
            continuation.yield(environment)
            continuation.finish()
        }
    }
}
