import Foundation

/// Gives the client its configuration for each request, so a change of environment applies to the next call.
protocol APIConfigurationProvider: Sendable {
    func configuration() async -> APIConfiguration
}

struct APIConfiguration: Sendable, Equatable, APIConfigurationProvider {
    let baseURL: URL

    init(baseURL: URL) {
        self.baseURL = baseURL
    }

    init(environment: APIEnvironment) {
        self.init(baseURL: environment.baseURL)
    }

    func configuration() async -> APIConfiguration {
        self
    }
}

/// The configuration of the environment kept in storage.
struct EnvironmentConfigurationProvider: APIConfigurationProvider {
    let storage: any EnvironmentStorage

    func configuration() async -> APIConfiguration {
        APIConfiguration(environment: await storage.load())
    }
}
