import Foundation
import Testing
@testable import Harness

struct PasskeyEndpointTests {
    @Test func givenPasskeys_thenGetsTheListAuthenticated() {
        let sut = PasskeyEndpoint.passkeys

        #expect(sut.path == "/v1/passkeys")
        #expect(sut.method == .get)
        #expect(sut.body == nil)
        #expect(sut.headers.isEmpty)
        #expect(sut.requiresAuthentication)
    }
}
