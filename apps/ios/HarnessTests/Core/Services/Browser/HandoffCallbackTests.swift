import Foundation
import Testing
@testable import Harness

struct HandoffCallbackTests {
    @Test func givenCallbackWithCode_whenCode_thenReturnsIt() {
        let url = URL(string: "harness://second-factor?code=hc_abc123")!

        #expect(HandoffCallback.code(in: url) == "hc_abc123")
    }

    @Test(arguments: [
        "harness://second-factor",
        "harness://second-factor?code=",
        "harness://second-factor?other=hc_abc123",
        "harness://other?code=hc_abc123",
        "https://example.com/second-factor?code=hc_abc123",
    ])
    func givenAnythingElse_whenCode_thenReturnsNil(raw: String) {
        #expect(HandoffCallback.code(in: URL(string: raw)!) == nil)
    }

    @Test func givenEncodedCode_whenCode_thenReturnsItDecoded() {
        let url = URL(string: "harness://second-factor?code=a%2Bb")!

        #expect(HandoffCallback.code(in: url) == "a+b")
    }

    @Test func givenTheSecondFactorURLScheme_thenItIsHarness() {
        #expect(HandoffCallback.scheme == "harness")
    }
}
