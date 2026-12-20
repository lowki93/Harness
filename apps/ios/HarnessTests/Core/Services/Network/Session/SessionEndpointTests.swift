import Foundation
import Testing
@testable import Harness

struct SessionEndpointTests {
    @Test func givenSessions_thenGetsAndRequiresAuthentication() {
        let sut = SessionEndpoint.sessions

        #expect(sut.path == "/v1/sessions")
        #expect(sut.method == .get)
        #expect(sut.body == nil)
        #expect(sut.requiresAuthentication)
    }

    @Test func givenLogOutSession_thenPostsToItsIdAuthenticated() {
        let sut = SessionEndpoint.logOutSession(id: "7b1f6c1e")

        #expect(sut.path == "/v1/sessions/7b1f6c1e/log-out")
        #expect(sut.method == .post)
        #expect(sut.body == nil)
        #expect(sut.requiresAuthentication)
    }

    @Test func givenLogOutOtherSessions_thenPostsAuthenticated() {
        let sut = SessionEndpoint.logOutOtherSessions

        #expect(sut.path == "/v1/sessions/log-out-others")
        #expect(sut.method == .post)
        #expect(sut.body == nil)
        #expect(sut.requiresAuthentication)
    }
}
