import Foundation
import Testing
@testable import Harness

struct StravaAPIModelTests {
    @Test func givenUnavailableFixture_whenToModel_thenIsUnavailable() throws {
        let dto = try JSONDecoder().decode(StravaStatusAPIModel.self, from: Fixture.data("strava-status-unavailable"))

        #expect(try dto.toModel() == .unavailable)
    }

    @Test func givenDisconnectedFixture_whenToModel_thenCarriesTheAuthorizeUrl() throws {
        let dto = try JSONDecoder().decode(StravaStatusAPIModel.self, from: Fixture.data("strava-status-disconnected"))

        let url = try #require(URL(string: "https://www.strava.com/oauth/mobile/authorize?client_id=12345&redirect_uri=harness://harness-staging.kevinbudain.fr/strava&response_type=code&approval_prompt=auto&scope=activity:read_all,activity:write"))
        #expect(try dto.toModel() == .disconnected(authorizeUrl: url))
    }

    @Test func givenConnectedFixture_whenToModel_thenIsConnected() throws {
        let dto = try JSONDecoder().decode(StravaStatusAPIModel.self, from: Fixture.data("strava-status-connected"))

        #expect(try dto.toModel() == .connected)
    }

    @Test func givenDisconnectedWithoutUrl_whenToModel_thenThrows() throws {
        let dto = try JSONDecoder().decode(StravaStatusAPIModel.self, from: Data(#"{"status":"disconnected"}"#.utf8))

        #expect(throws: (any Error).self) { try dto.toModel() }
    }

    @Test func givenUnknownStatus_whenToModel_thenThrows() throws {
        let dto = try JSONDecoder().decode(StravaStatusAPIModel.self, from: Data(#"{"status":"paused"}"#.utf8))

        #expect(throws: (any Error).self) { try dto.toModel() }
    }
}
