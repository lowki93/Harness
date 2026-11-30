import Foundation
import Testing
@testable import Harness

struct UserEndpointTests {
    @Test func givenMe_thenGetsAndRequiresAuthentication() {
        let sut = UserEndpoint.me

        #expect(sut.path == "/v1/users/me")
        #expect(sut.method == .get)
        #expect(sut.body == nil)
        #expect(sut.headers.isEmpty)
        #expect(sut.requiresAuthentication)
    }
}
