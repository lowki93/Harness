import Foundation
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

    @Test func whenMakeURLSession_thenRequestTimeoutIsTenSeconds() {
        #expect(sut.makeURLSession().configuration.timeoutIntervalForRequest == 10)
    }

    @Test func whenMakeURLSession_thenNoCookiesAreStored() {
        let configuration = sut.makeURLSession().configuration
        #expect(configuration.httpCookieStorage == nil)
        #expect(!configuration.httpShouldSetCookies)
    }

    @Test func givenAnyBuild_whenMakeAPIConfiguration_thenBaseURLIsTheDevTunnel() {
        #expect(sut.makeAPIConfiguration().baseURL == URL(string: "https://equal-catering-tropics.ngrok-free.dev"))
    }

    @Test func whenMakeAuthRepositoryTwice_thenReturnsTheSameInstance() {
        // Both instances stay alive so a fresh one cannot reuse the first's address.
        let first = sut.makeAuthRepository() as AnyObject
        let second = sut.makeAuthRepository() as AnyObject
        // ObjectIdentifier, not `===` inside #expect: Swift 6.3.3 (Xcode 26.6, CI) crashes lowering that macro expansion.
        let isSameInstance = withExtendedLifetime((first, second)) { ObjectIdentifier(first) == ObjectIdentifier(second) }
        #expect(isSameInstance)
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
