import Foundation
import Testing
@testable import Harness

struct UserDefaultsEnvironmentStorageTests {
    let suiteName = "harness.tests.\(UUID().uuidString)"

    @Test func givenFreshInstall_whenLoaded_thenStagingIsActive() async {
        let sut = UserDefaultsEnvironmentStorage(suiteName: suiteName)

        #expect(await sut.load() == .staging)
    }

    @Test func givenDevSaved_whenRestarted_thenDevIsStillActive() async {
        await UserDefaultsEnvironmentStorage(suiteName: suiteName).save(.dev)

        let restarted = UserDefaultsEnvironmentStorage(suiteName: suiteName)

        #expect(await restarted.load() == .dev)
    }

    @Test func givenDevSavedThenStaging_whenRestarted_thenStagingIsActive() async {
        let first = UserDefaultsEnvironmentStorage(suiteName: suiteName)
        await first.save(.dev)
        await first.save(.staging)

        #expect(await UserDefaultsEnvironmentStorage(suiteName: suiteName).load() == .staging)
    }

    @Test func givenUnknownStoredValue_whenLoaded_thenStagingIsActive() async {
        UserDefaults(suiteName: suiteName)!.set("production", forKey: "api.environment")

        #expect(await UserDefaultsEnvironmentStorage(suiteName: suiteName).load() == .staging)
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
