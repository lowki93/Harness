import Foundation
import Testing
@testable import Harness

struct EventEndpointTests {
    @Test func givenProfileEvents_thenGetsTheStreamAuthenticated() {
        let sut = EventEndpoint.profileEvents

        #expect(sut.path == "/v1/events")
        #expect(sut.method == .get)
        #expect(sut.body == nil)
        #expect(sut.requiresAuthentication)
    }
}
