import Foundation
import Testing
@testable import Harness

struct StravaAuthorizationLauncherTests {
    /// D27: the Strava app opens on the same authorization, with `strava://` in place of Strava's https page and the same query.
    @Test func givenMobileAuthorizeUrl_whenStravaAppURL_thenSwapsTheSchemeAndHostAndKeepsTheQuery() throws {
        let url = try #require(URL(string: "https://www.strava.com/oauth/mobile/authorize?client_id=12345&redirect_uri=harness://host.example.com/strava&state=s1"))

        let appURL = DefaultStravaAuthorizationLauncher.stravaAppURL(for: url)

        #expect(appURL?.absoluteString == "strava://oauth/mobile/authorize?client_id=12345&redirect_uri=harness://host.example.com/strava&state=s1")
    }

    @Test(arguments: [
        "https://www.strava.com/oauth/authorize?client_id=1",
        "https://example.com/oauth/mobile/authorize?client_id=1",
    ])
    func givenAnotherUrl_whenStravaAppURL_thenIsNil(address: String) throws {
        let url = try #require(URL(string: address))

        #expect(DefaultStravaAuthorizationLauncher.stravaAppURL(for: url) == nil)
    }
}
