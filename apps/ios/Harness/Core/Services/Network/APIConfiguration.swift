import Foundation

struct APIConfiguration: Sendable, Equatable {
    let baseURL: URL

    init(baseURL: URL) {
        self.baseURL = baseURL
    }

    init(environment: APIEnvironment) {
        self.init(baseURL: environment.baseURL)
    }
}
