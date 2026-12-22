import Foundation
import SwiftRouting
import UIKit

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
    /// Carries the profile stream only: its timeouts outlast the server's pings (D26). Tests inject one session for both.
    private lazy var streamSession: any HTTPSession = injectedSession ?? makeStreamingURLSession()
    /// One storage for the app: it is the single owner of the Keychain item and the token provider of the API client (D48, D49).
    /// It owns its own `UserDefaults` suite, never `.standard`.
    let sessionStorage: KeychainSessionStorage
    /// The persisted API environment (D9), read by the API client for each request.
    private let environmentStorage: UserDefaultsEnvironmentStorage
    /// One for the app: it holds the environment subscribers. The root view follows `activeEnvironment`, which it feeds.
    private lazy var environmentRepository = DefaultEnvironmentRepository(environmentStorage: environmentStorage, sessionStorage: sessionStorage)
    let activeEnvironment = ActiveEnvironment()
    /// One for the app, whatever the environment: the pending Strava authorization lives in memory only and reads who is signed in
    /// from the shared storage (D28).
    private let stravaAuthorizationRepository: DefaultStravaAuthorizationRepository
    /// One of each repository for the app; both share the one storage, whose generation guard sees every save and clear (D16, D57).
    /// They are built for one environment and rebuilt when the environment changes, since their client holds the base URL.
    private var repositories: Repositories?
    /// One for the app: it keeps the browser sheet it presents.
    private lazy var passkeyBrowserSession = WebAuthenticationPasskeyBrowserSession()
    /// The latest URL that reached the app before the environment was known, when no root view model existed yet (D32).
    private var pendingURL: URL?

    /// Production uses the defaults; tests inject a session, a keychain and a unique suite.
    init(
        session: (any HTTPSession)? = nil,
        keychain: any TokenKeychain = KeychainAccessTokenStore(service: "com.harness.session"),
        defaultsSuite: String = "Session"
    ) {
        injectedSession = session
        sessionStorage = KeychainSessionStorage(keychain: keychain, suiteName: defaultsSuite)
        stravaAuthorizationRepository = DefaultStravaAuthorizationRepository(storage: sessionStorage)
        environmentStorage = UserDefaultsEnvironmentStorage(suiteName: "\(defaultsSuite).environment")
    }

    // MARK: - ViewModels

    func makeRootViewModel() -> RootViewModel {
        RootViewModel(
            repository: makeUserRepository(),
            authRepository: makeAuthRepository(),
            stravaAuthorization: makeStravaAuthorizationRepository(),
            takePendingURL: { [unowned self] in
                defer { pendingURL = nil }
                return pendingURL
            }
        )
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

    func makeSecondFactorViewModel(router: any RouterModel) -> SecondFactorViewModel {
        SecondFactorViewModel(repository: makeAuthRepository(), browserSession: makePasskeyBrowserSession(), router: router)
    }

    func makeSignedInViewModel(user: User, router: any RouterModel, tabRouter: (any TabRouterModel)? = nil) -> SignedInViewModel {
        SignedInViewModel(user: user, authRepository: makeAuthRepository(), userRepository: makeUserRepository(), router: router, tabRouter: tabRouter)
    }

    func makeAppFlowViewModel(user: User) -> AppFlowViewModel {
        AppFlowViewModel(
            user: user,
            userRepository: makeUserRepository(),
            imageLoader: URLSessionAvatarImageLoader(),
            stravaAuthorization: makeStravaAuthorizationRepository()
        )
    }

    func makeActivitiesViewModel(user: User) -> ActivitiesViewModel {
        ActivitiesViewModel(
            user: user,
            repository: makeStravaRepository(),
            authorization: makeStravaAuthorizationRepository(),
            launcher: makeStravaAuthorizationLauncher()
        )
    }

    func makeNotificationsViewModel() -> NotificationsViewModel {
        NotificationsViewModel(repository: makeNotificationRepository())
    }

    func makeNotificationSettingsViewModel() -> NotificationSettingsViewModel {
        NotificationSettingsViewModel(repository: makeNotificationRepository())
    }

    func makeProfileViewModel(router: any RouterModel) -> ProfileViewModel {
        ProfileViewModel(
            repository: makeUserRepository(),
            imageProcessor: makeAvatarImageProcessor(),
            router: router
        )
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

    func makeSecurityViewModel(router: any RouterModel) -> SecurityViewModel {
        SecurityViewModel(repository: makePasskeyRepository(), router: router)
    }

    func makeDevicesViewModel() -> DevicesViewModel {
        DevicesViewModel(repository: makeSessionRepository())
    }

    #if DEBUG
    func makeEnvironmentPickerViewModel() -> EnvironmentPickerViewModel {
        EnvironmentPickerViewModel(repository: makeEnvironmentRepository())
    }
    #endif

    // MARK: - Repositories

    func makeEnvironmentRepository() -> some EnvironmentRepository {
        environmentRepository
    }

    func makeAuthRepository() -> some AuthRepository {
        currentRepositories.auth
    }

    func makeUserRepository() -> some UserRepository {
        currentRepositories.user
    }

    func makeNotificationRepository() -> some NotificationRepository {
        currentRepositories.notification
    }

    func makeStravaRepository() -> some StravaRepository {
        currentRepositories.strava
    }

    func makeStravaAuthorizationRepository() -> some StravaAuthorizationRepository {
        stravaAuthorizationRepository
    }

    func makeSessionRepository() -> some SessionRepository {
        currentRepositories.session
    }

    func makePasskeyRepository() -> some PasskeyRepository {
        currentRepositories.passkey
    }

    // MARK: - Services

    func makeAuthNetworkService() -> some AuthNetworkService {
        DefaultAuthNetworkService(apiClient: makeAPIClient(), decoder: makeJSONDecoder())
    }

    func makeUserNetworkService() -> some UserNetworkService {
        DefaultUserNetworkService(apiClient: makeAPIClient(), decoder: makeJSONDecoder())
    }

    func makeNotificationNetworkService() -> some NotificationNetworkService {
        DefaultNotificationNetworkService(apiClient: makeAPIClient(), decoder: makeJSONDecoder())
    }

    func makeStravaNetworkService() -> some StravaNetworkService {
        DefaultStravaNetworkService(apiClient: makeAPIClient(), decoder: makeJSONDecoder())
    }

    func makeStravaAuthorizationLauncher() -> some StravaAuthorizationLauncher {
        DefaultStravaAuthorizationLauncher()
    }

    func makeSessionNetworkService() -> some SessionNetworkService {
        DefaultSessionNetworkService(apiClient: makeAPIClient(), decoder: makeJSONDecoder())
    }

    func makePasskeyNetworkService() -> some PasskeyNetworkService {
        DefaultPasskeyNetworkService(apiClient: makeAPIClient(), decoder: makeJSONDecoder())
    }

    func makeEventNetworkService() -> some EventNetworkService {
        DefaultEventNetworkService(apiClient: makeAPIClient(), decoder: makeJSONDecoder())
    }

    func makePasskeyBrowserSession() -> some PasskeyBrowserSession {
        passkeyBrowserSession
    }

    func makeAvatarImageProcessor() -> some AvatarImageProcessor {
        DefaultAvatarImageProcessor()
    }

    /// Shares the app's `HTTPSession` but not the API client: the photo goes to storage with no Bearer token (D28).
    func makeAvatarUploadService() -> some AvatarUploadService {
        DefaultAvatarUploadService(session: session)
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

    /// Like `makeURLSession()`, but the connection stays open: the request timeout is the silence allowed between two
    /// packets (the server pings every 25 s), and the resource timeout covers the 30 minute stream lifetime (D26).
    func makeStreamingURLSession() -> URLSession {
        let configuration = URLSessionConfiguration.default
        configuration.timeoutIntervalForRequest = 60
        configuration.timeoutIntervalForResource = 35 * 60
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        configuration.urlCache = nil
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: configuration)
    }

    func makeAPIConfigurationProvider() -> some APIConfigurationProvider {
        EnvironmentConfigurationProvider(storage: environmentStorage)
    }

    func makeAPIClient() -> some APIClient {
        DefaultAPIClient(configuration: makeAPIConfigurationProvider(), session: session, streamSession: streamSession, tokenProvider: sessionStorage, userAgent: makeUserAgent())
    }

    /// `Harness-iOS/<CFBundleShortVersionString> (<iPhone|iPad>)`.
    func makeUserAgent() -> String {
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
        return "Harness-iOS/\(version) (\(UIDevice.current.model))"
    }

    /// Keeps `activeEnvironment` in step with the repository, for the life of the app.
    /// Called from the app entry point, present from the first frame. Before the environment is known the repositories do not
    /// exist for good (they are built per environment), so the URL waits for the root view model, which opens it on appear.
    func open(url: URL) async {
        guard activeEnvironment.current != nil else {
            pendingURL = url
            return
        }
        await makeRootViewModel().open(url: url)
    }

    func observeEnvironment() async {
        await activeEnvironment.observe(environmentRepository)
    }

    func makeJSONDecoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return decoder
    }
}

private extension AppDependencies {
    struct Repositories {
        let environment: APIEnvironment?
        let auth: DefaultAuthRepository
        let user: DefaultUserRepository
        let notification: DefaultNotificationRepository
        let strava: DefaultStravaRepository
        let session: DefaultSessionRepository
        let passkey: DefaultPasskeyRepository
    }

    var currentRepositories: Repositories {
        if let repositories, repositories.environment == activeEnvironment.current { return repositories }
        let user = DefaultUserRepository(
            networkService: makeUserNetworkService(),
            eventService: makeEventNetworkService(),
            storage: sessionStorage,
            uploadService: makeAvatarUploadService()
        )
        let built = Repositories(
            environment: activeEnvironment.current,
            auth: DefaultAuthRepository(
                networkService: makeAuthNetworkService(),
                storage: sessionStorage,
                webBaseURL: (activeEnvironment.current ?? .staging).webURL
            ),
            user: user,
            notification: DefaultNotificationRepository(networkService: makeNotificationNetworkService(), storage: sessionStorage, userRepository: user),
            strava: DefaultStravaRepository(networkService: makeStravaNetworkService(), storage: sessionStorage, userRepository: user),
            session: DefaultSessionRepository(networkService: makeSessionNetworkService(), storage: sessionStorage, userRepository: user),
            passkey: DefaultPasskeyRepository(networkService: makePasskeyNetworkService(), storage: sessionStorage, userRepository: user)
        )
        repositories = built
        return built
    }
}
