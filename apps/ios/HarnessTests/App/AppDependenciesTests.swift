import Foundation
import SwiftRoutingTestSupport
import Testing
@testable import Harness

@MainActor
struct AppDependenciesTests {
    let suiteName = "harness.tests.\(UUID().uuidString)"
    let session = HTTPSessionMock(statusCode: 200)
    let sut: AppDependencies

    init() {
        sut = AppDependencies(session: session, keychain: TokenKeychainFake(), defaultsSuite: suiteName)
    }

    @Test func whenMakeProfileViewModel_thenFieldsStartEmptyAndSaveIsDisabled() {
        let viewModel = sut.makeProfileViewModel(router: RouterSpy(root: AppRoute.home))

        #expect(viewModel.username.isEmpty)
        #expect(!viewModel.canSave)
    }

    @Test func givenEnvironmentSwitched_whenNotificationsRequested_thenItTargetsTheNewBaseURL() async throws {
        await sut.makeEnvironmentRepository().select(.dev)

        _ = try? await sut.makeNotificationRepository().notifications()

        let request = try #require(await session.requests.first)
        #expect(request.url?.host() == "equal-catering-tropics.ngrok-free.dev")
    }

    /// The Bearer token is added by the client for each notification endpoint (D48).
    @Test func givenSavedSession_whenNotificationsRequested_thenCarriesTheStoredBearerOnTheNotificationRoute() async throws {
        try await sut.sessionStorage.save(Session(token: "tok_abc123", email: "ada@example.com"))
        let service = sut.makeNotificationNetworkService()

        _ = try? await service.notifications()

        let request = try #require(await session.requests.first)
        #expect(request.url?.path() == "/api/v1/notifications")
        #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer tok_abc123")
    }

    /// The session list is its own resource: `/v1/sessions`, no longer under `/v1/users/me`.
    @Test func givenSavedSession_whenDevicesRequested_thenCarriesTheStoredBearerOnTheSessionsRoute() async throws {
        try await sut.sessionStorage.save(Session(token: "tok_abc123", email: "ada@example.com"))

        _ = try? await sut.makeSessionRepository().devices()

        let request = try #require(await session.requests.first)
        #expect(request.url?.path() == "/api/v1/sessions")
        #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer tok_abc123")
    }

    @Test func givenSavedSession_whenTwoFactorStatusRequested_thenItUsesThePasskeysRoute() async throws {
        try await sut.sessionStorage.save(Session(token: "tok_abc123", email: "ada@example.com"))

        _ = try? await sut.makePasskeyRepository().twoFactorStatus()

        let request = try #require(await session.requests.first)
        #expect(request.url?.path() == "/api/v1/passkeys")
    }

    @Test func whenMakeNotificationSettingsViewModel_thenEverySwitchStartsOn() {
        let viewModel = sut.makeNotificationSettingsViewModel()

        #expect(viewModel.isOn(.newSignIn, .push))
        #expect(!viewModel.isLoaded)
    }

    @Test func whenMakeURLSession_thenRequestTimeoutIsTenSeconds() {
        #expect(sut.makeURLSession().configuration.timeoutIntervalForRequest == 10)
    }

    /// The profile stream stays open for 30 minutes and the server pings every 25 s: neither timeout may cut it short (D26).
    @Test func whenMakeStreamingURLSession_thenTimeoutsOutlastThePingAndTheStreamLifetime() {
        let configuration = sut.makeStreamingURLSession().configuration
        #expect(configuration.timeoutIntervalForRequest >= 60)
        #expect(configuration.timeoutIntervalForResource >= 30 * 60)
    }

    @Test func whenMakeStreamingURLSession_thenNoCookiesAndNoCache() {
        let configuration = sut.makeStreamingURLSession().configuration
        #expect(configuration.httpCookieStorage == nil)
        #expect(!configuration.httpShouldSetCookies)
        #expect(configuration.urlCache == nil)
    }

    @Test func givenInjectedSession_whenFollowingTheStream_thenItCarriesTheStreamToo() async throws {
        _ = try await sut.makeAPIClient().lines(for: EventEndpoint.profileEvents)

        #expect(await session.linesRequests.count == 1)
    }

    @Test func whenMakeURLSession_thenNoCookiesAreStored() {
        let configuration = sut.makeURLSession().configuration
        #expect(configuration.httpCookieStorage == nil)
        #expect(!configuration.httpShouldSetCookies)
    }

    /// `/v1/users/me` carries the email: nothing is written to an on-disk cache that would outlive log out.
    @Test func whenMakeURLSession_thenNoResponseIsCached() {
        let configuration = sut.makeURLSession().configuration
        #expect(configuration.urlCache == nil)
        #expect(configuration.requestCachePolicy == .reloadIgnoringLocalCacheData)
    }

    @Test func givenFreshInstall_whenSendingARequest_thenItTargetsStaging() async throws {
        _ = try await sut.makeAPIClient().send(UserEndpoint.me)

        let request = try #require(await session.requests.first)
        #expect(request.url?.absoluteString == "https://harness-staging.kevinbudain.fr/api/v1/users/me")
    }

    @Test func whenSendingARequest_thenItCarriesTheHarnessIOSUserAgent() async throws {
        _ = try await sut.makeAPIClient().send(UserEndpoint.me)

        let request = try #require(await session.requests.first)
        let userAgent = try #require(request.value(forHTTPHeaderField: "User-Agent"))
        #expect(userAgent.hasPrefix("Harness-iOS/"))
        #expect(userAgent.hasSuffix(")"))
    }

    @Test func givenEnvironmentSwitched_whenMakeUserRepository_thenItIsRebuilt() {
        let before = sut.makeUserRepository() as AnyObject

        sut.activeEnvironment.update(.dev)

        #expect(sut.makeUserRepository() as AnyObject !== before)
    }

    @Test func givenEnvironmentSwitched_whenSendingARequest_thenItTargetsTheNewBaseURL() async throws {
        await sut.makeEnvironmentRepository().select(.dev)

        _ = try await sut.makeAPIClient().send(UserEndpoint.me)

        let request = try #require(await session.requests.first)
        #expect(request.url?.host() == "equal-catering-tropics.ngrok-free.dev")
    }

    @Test func whenMakeAuthRepositoryTwice_thenReturnsTheSameInstance() {
        let first = sut.makeAuthRepository() as AnyObject
        let second = sut.makeAuthRepository() as AnyObject
        #expect(first === second)
    }

    @Test func whenMakeUserRepositoryTwice_thenReturnsTheSameInstance() {
        let first = sut.makeUserRepository() as AnyObject
        let second = sut.makeUserRepository() as AnyObject
        #expect(first === second)
    }

    @Test func givenSavedSession_whenClientSendsAuthenticatedRequest_thenCarriesTheStoredBearer() async throws {
        try await sut.sessionStorage.save(Session(token: "tok_abc123", email: "ada@example.com"))

        _ = try await sut.makeAPIClient().send(UserEndpoint.me)

        let request = try #require(await session.requests.first)
        #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer tok_abc123")
    }

    @Test func givenSavedSession_thenTheEmailLivesInItsOwnSuiteNotInStandard() async throws {
        try await sut.sessionStorage.save(Session(token: "tok_abc123", email: "ada@example.com"))

        #expect(UserDefaults(suiteName: suiteName)?.string(forKey: "session.email") == "ada@example.com")
        #expect(UserDefaults.standard.string(forKey: "session.email") != "ada@example.com")
    }
}

extension AppDependenciesTests {
    private static let verifyURL = URL(string: "https://harness-staging.kevinbudain.fr/code-link/verify#482971")!
    private static let code = VerificationCode("482971")!

    /// From the first frame: the app opens a link before the environment is known, and the root reads it once it exists.
    @Test func givenNoEnvironmentYet_whenOpenURL_thenItIsKeptUntilTheRootViewModelOpensIt() async {
        await sut.open(url: Self.verifyURL)
        await sut.makeRootViewModel().openPendingLink()

        var links = await sut.makeAuthRepository().incomingLinks().makeAsyncIterator()
        #expect(await links.next() == .link(.verifyEmail(Self.code)))
    }

    @Test func givenEnvironment_whenOpenURL_thenItGoesStraightToTheRepository() async {
        sut.activeEnvironment.update(.dev)

        await sut.open(url: Self.verifyURL)

        var links = await sut.makeAuthRepository().incomingLinks().makeAsyncIterator()
        #expect(await links.next() == .link(.verifyEmail(Self.code)))
    }
}

@MainActor
struct ActiveEnvironmentTests {
    @Test func givenNothingObserved_thenThereIsNoEnvironmentYet() {
        #expect(ActiveEnvironment().current == nil)
    }

    @Test func whenObservingTheRepository_thenCurrentFollowsIt() async {
        let sut = ActiveEnvironment()

        await sut.observe(EnvironmentRepositoryMock(environment: .dev))

        #expect(sut.current == .dev)
    }
}
