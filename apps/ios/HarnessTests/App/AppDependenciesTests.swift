import Foundation
import Testing
@testable import Harness

@MainActor
struct AppDependenciesTests {
    let sut = AppDependencies()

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
}
