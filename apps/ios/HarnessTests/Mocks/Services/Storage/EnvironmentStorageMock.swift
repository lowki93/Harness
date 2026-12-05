import Foundation
@testable import Harness

/// In-memory environment storage that records what was saved.
actor EnvironmentStorageMock: EnvironmentStorage {
    private(set) var environment: APIEnvironment
    private(set) var saves: [APIEnvironment] = []

    init(environment: APIEnvironment = .staging) {
        self.environment = environment
    }

    func load() async -> APIEnvironment {
        environment
    }

    func save(_ environment: APIEnvironment) async {
        saves.append(environment)
        self.environment = environment
    }
}
