import Foundation
import Testing
@testable import Harness

struct StravaEndpointTests {
    @Test func givenStatus_thenGetsTheMobileAuthorizeUrlAuthenticated() {
        let sut = StravaEndpoint.status

        #expect(sut.path == "/v1/strava")
        #expect(sut.method == .get)
        #expect(sut.queryItems == [URLQueryItem(name: "client", value: "mobile")])
        #expect(sut.body == nil)
        #expect(sut.requiresAuthentication)
    }

    @Test func givenConnect_thenPostsTheCodeAndScopeAuthenticated() throws {
        let sut = StravaEndpoint.connect(code: "c1", scope: "read,activity:write")

        #expect(sut.path == "/v1/strava/connection")
        #expect(sut.method == .post)
        #expect(sut.queryItems.isEmpty)
        #expect(sut.requiresAuthentication)
        let body = try #require(sut.body)
        #expect(try JSONDecoder().decode([String: String].self, from: body) == ["code": "c1", "scope": "read,activity:write"])
    }

    @Test func givenDisconnect_thenDeletesTheConnectionAuthenticatedWithNoBody() {
        let sut = StravaEndpoint.disconnect

        #expect(sut.path == "/v1/strava/connection")
        #expect(sut.method == .delete)
        #expect(sut.body == nil)
        #expect(sut.requiresAuthentication)
    }
}
