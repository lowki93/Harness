import Foundation
import SwiftRouting

/// The composition root, global so the App layer (the app entry point, SwiftUI route destinations) reaches it directly.
/// View models, repositories and services never read it: they receive their dependencies through `init` (D47).
@MainActor let appDependencies = AppDependencies()

/// Composition root: the only place where concrete implementations are created and wired.
/// Every `make…()` returns a new instance, without any DI framework, except the shared state listed below.
@MainActor
final class AppDependencies {
    /// Shared network session, kept so connections are reused.
    private lazy var session: any HTTPSession = injectedSession ?? makeURLSession()
    private let injectedSession: (any HTTPSession)?
    /// One storage for the app: it is the single owner of the Keychain item and the token provider of the API client (D48, D49).
    /// It owns its own `UserDefaults` suite, never `.standard`.
    let sessionStorage: KeychainSessionStorage
    /// One repository for the app: its generation counter must see every sign up, log in and log out (D16).
    private lazy var authRepository = DefaultAuthRepository(
        networkService: makeAuthNetworkService(),
        userService: makeUserNetworkService(),
        storage: sessionStorage
    )

    /// Production uses the defaults; tests inject a session, a keychain and a unique suite.
    init(
        session: (any HTTPSession)? = nil,
        keychain: any TokenKeychain = KeychainAccessTokenStore(service: "com.harness.session"),
        defaultsSuite: String = "Session"
    ) {
        injectedSession = session
        sessionStorage = KeychainSessionStorage(keychain: keychain, suiteName: defaultsSuite)
    }

    // MARK: - ViewModels

    func makeRootViewModel() -> RootViewModel {
        RootViewModel(repository: makeAuthRepository())
    }

    func makeLogInViewModel(notice: LogInError?, router: any RouterModel) -> LogInViewModel {
        LogInViewModel(repository: makeAuthRepository(), router: router, notice: notice)
    }

    func makeSignUpViewModel(router: any RouterModel) -> SignUpViewModel {
        SignUpViewModel(repository: makeAuthRepository(), router: router)
    }

    func makeSignedInViewModel(email: String, verifiesSession: Bool, router: any RouterModel) -> SignedInViewModel {
        SignedInViewModel(email: email, verifiesSession: verifiesSession, repository: makeAuthRepository(), router: router)
    }

    // MARK: - Repositories

    func makeAuthRepository() -> some AuthRepository {
        authRepository
    }

    // MARK: - Services

    func makeAuthNetworkService() -> some AuthNetworkService {
        DefaultAuthNetworkService(apiClient: makeAPIClient(), decoder: makeJSONDecoder())
    }

    func makeUserNetworkService() -> some UserNetworkService {
        DefaultUserNetworkService(apiClient: makeAPIClient(), decoder: makeJSONDecoder())
    }

    // MARK: - Network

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
        DefaultAPIClient(configuration: makeAPIConfiguration(), session: session, tokenProvider: sessionStorage)
    }

    func makeJSONDecoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return decoder
    }
}
