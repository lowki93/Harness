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
    /// The active API environment, persisted (D9).
    let environmentStore: EnvironmentStore
    /// One of each repository for the app; both share the one storage, whose generation guard sees every save and clear (D16, D57).
    /// They are built for one environment and rebuilt when the environment changes, since their client holds the base URL.
    private var repositories: Repositories?

    /// Production uses the defaults; tests inject a session, a keychain and a unique suite.
    init(
        session: (any HTTPSession)? = nil,
        keychain: any TokenKeychain = KeychainAccessTokenStore(service: "com.harness.session"),
        defaultsSuite: String = "Session"
    ) {
        injectedSession = session
        sessionStorage = KeychainSessionStorage(keychain: keychain, suiteName: defaultsSuite)
        environmentStore = EnvironmentStore(defaults: UserDefaults(suiteName: "\(defaultsSuite).environment") ?? .standard)
    }

    // MARK: - ViewModels

    func makeRootViewModel() -> RootViewModel {
        RootViewModel(repository: makeUserRepository())
    }

    func makeLogInViewModel(router: any RouterModel) -> LogInViewModel {
        LogInViewModel(authRepository: makeAuthRepository(), userRepository: makeUserRepository(), router: router)
    }

    func makeSignUpViewModel(router: any RouterModel) -> SignUpViewModel {
        SignUpViewModel(repository: makeAuthRepository(), router: router)
    }

    func makeCheckEmailViewModel(router: any RouterModel) -> CheckEmailViewModel {
        CheckEmailViewModel(repository: makeAuthRepository(), clock: ContinuousClock(), router: router)
    }

    func makeForgotPasswordViewModel(router: any RouterModel) -> ForgotPasswordViewModel {
        ForgotPasswordViewModel(repository: makeAuthRepository(), router: router)
    }

    func makeResetPasswordViewModel(router: any RouterModel) -> ResetPasswordViewModel {
        ResetPasswordViewModel(repository: makeAuthRepository(), clock: ContinuousClock(), router: router)
    }

    func makeSignedInViewModel(user: User, router: any RouterModel) -> SignedInViewModel {
        SignedInViewModel(user: user, authRepository: makeAuthRepository(), userRepository: makeUserRepository(), router: router)
    }

    func makeChangePasswordViewModel(router: any RouterModel) -> ChangePasswordViewModel {
        ChangePasswordViewModel(repository: makeUserRepository(), router: router)
    }

    func makeDeleteUserViewModel(router: any RouterModel) -> DeleteUserViewModel {
        DeleteUserViewModel(repository: makeUserRepository(), router: router)
    }

    func makeChangeEmailViewModel(router: any RouterModel) -> ChangeEmailViewModel {
        ChangeEmailViewModel(repository: makeUserRepository(), router: router)
    }

    func makeConfirmEmailViewModel(router: any RouterModel) -> ConfirmEmailViewModel {
        ConfirmEmailViewModel(repository: makeUserRepository(), clock: ContinuousClock(), router: router)
    }

    #if DEBUG
    func makeEnvironmentPickerViewModel() -> EnvironmentPickerViewModel {
        EnvironmentPickerViewModel(store: environmentStore, storage: sessionStorage)
    }
    #endif

    // MARK: - Repositories

    func makeAuthRepository() -> some AuthRepository {
        currentRepositories.auth
    }

    func makeUserRepository() -> some UserRepository {
        currentRepositories.user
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
        // Responses carry user data (`/v1/users/me`): no on-disk cache that would outlive log out.
        configuration.urlCache = nil
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: configuration)
    }

    func makeAPIConfiguration() -> APIConfiguration {
        APIConfiguration(environment: environmentStore.current)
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

private extension AppDependencies {
    struct Repositories {
        let environment: APIEnvironment
        let auth: DefaultAuthRepository
        let user: DefaultUserRepository
    }

    var currentRepositories: Repositories {
        if let repositories, repositories.environment == environmentStore.current { return repositories }
        let built = Repositories(
            environment: environmentStore.current,
            auth: DefaultAuthRepository(networkService: makeAuthNetworkService(), storage: sessionStorage),
            user: DefaultUserRepository(networkService: makeUserNetworkService(), storage: sessionStorage)
        )
        repositories = built
        return built
    }
}
