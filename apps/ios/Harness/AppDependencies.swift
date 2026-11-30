import Foundation

/// Composition root: the only place where concrete implementations are created and wired.
/// View models, repositories and services receive their dependencies through `init` and never read it.
/// Every `make…()` returns a new instance, without any DI framework.
@MainActor
final class AppDependencies {
    /// Shared network session, kept so connections are reused.
    private lazy var session = makeURLSession()

    func makeURLSession() -> URLSession {
        let configuration = URLSessionConfiguration.default
        configuration.timeoutIntervalForRequest = 10
        // The token travels as a Bearer header; no cookie must be stored or sent (D17).
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        return URLSession(configuration: configuration)
    }

    func makeAPIConfiguration() -> APIConfiguration {
        .current
    }

    func makeAPIClient() -> some APIClient {
        DefaultAPIClient(configuration: makeAPIConfiguration(), session: session)
    }

    func makeJSONDecoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return decoder
    }

    func makeAuthNetworkService() -> some AuthNetworkService {
        DefaultAuthNetworkService(apiClient: makeAPIClient(), decoder: makeJSONDecoder())
    }

    func makeSessionStorage() -> some SessionStorage {
        KeychainSessionStorage()
    }

    /// The repository holds no mutable state of its own, but it is the single facade for the session (ADR-0009).
    func makeAuthRepository() -> some AuthRepository {
        DefaultAuthRepository(networkService: makeAuthNetworkService(), storage: makeSessionStorage())
    }
}
