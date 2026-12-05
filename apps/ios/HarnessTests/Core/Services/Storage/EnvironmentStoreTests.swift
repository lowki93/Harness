import Foundation
import Testing
@testable import Harness

@MainActor
struct EnvironmentStoreTests {
    let suiteName = "harness.tests.\(UUID().uuidString)"
    let defaults: UserDefaults

    init() {
        defaults = UserDefaults(suiteName: suiteName)!
    }

    @Test func givenFreshInstall_whenCreated_thenStagingIsActive() {
        let sut = EnvironmentStore(defaults: defaults)

        #expect(sut.current == .staging)
    }

    @Test func givenDevPicked_whenRestarted_thenDevIsStillActive() {
        EnvironmentStore(defaults: defaults).select(.dev)

        let restarted = EnvironmentStore(defaults: defaults)

        #expect(restarted.current == .dev)
    }

    @Test func givenDevPickedThenStaging_whenRestarted_thenStagingIsActive() {
        let first = EnvironmentStore(defaults: defaults)
        first.select(.dev)
        first.select(.staging)

        #expect(EnvironmentStore(defaults: defaults).current == .staging)
    }

    @Test func givenUnknownStoredValue_whenCreated_thenStagingIsActive() {
        defaults.set("production", forKey: "api.environment")

        #expect(EnvironmentStore(defaults: defaults).current == .staging)
    }

    @Test func environmentsExposeTheirBaseURL() {
        #expect(APIEnvironment.dev.baseURL == URL(string: "https://equal-catering-tropics.ngrok-free.dev"))
        #expect(APIEnvironment.staging.baseURL == URL(string: "https://harness-staging.kevinbudain.fr/api"))
    }

    /// Paths are appended to the base URL, so the staging `/api` prefix must survive.
    @Test func givenStaging_whenAppendingAPath_thenThePrefixIsKept() {
        let url = APIEnvironment.staging.baseURL.appending(path: "/v1/users/me")

        #expect(url.absoluteString == "https://harness-staging.kevinbudain.fr/api/v1/users/me")
    }
}
