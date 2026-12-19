import Foundation
import Testing
@testable import Harness

struct APIEnvironmentTests {
    @Test func givenStaging_whenWebURL_thenIsTheOriginWithoutTheApiPrefix() {
        #expect(APIEnvironment.staging.webURL.absoluteString == "https://harness-staging.kevinbudain.fr")
    }

    @Test func givenDev_whenWebURL_thenIsTheTunnelOrigin() {
        #expect(APIEnvironment.dev.webURL == APIEnvironment.dev.baseURL)
    }
}
