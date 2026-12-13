import Foundation
import Testing
@testable import Harness

struct NotificationNetworkServiceTests {
    @Test func givenListFixture_whenNotifications_thenReturnsTheListFromTheListEndpoint() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("notifications")))
        let sut = DefaultNotificationNetworkService(apiClient: client, decoder: JSONDecoder())

        let list = try await sut.notifications()

        #expect(list.items.count == 3)
        #expect(list.unreadCount == 7)
        #expect(await client.endpoints as? [NotificationEndpoint] == [.list])
    }

    @Test func givenNoContent_whenMarkAllRead_thenPostsToTheReadEndpoint() async throws {
        let client = APIClientMock(result: .success(Data()), statusCode: 204)
        let sut = DefaultNotificationNetworkService(apiClient: client, decoder: JSONDecoder())

        try await sut.markAllRead()

        #expect(await client.endpoints as? [NotificationEndpoint] == [.markAllRead])
    }

    @Test func givenSettingsFixture_whenSettings_thenReturnsTheMatrix() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("notification-settings")))
        let sut = DefaultNotificationNetworkService(apiClient: client, decoder: JSONDecoder())

        let settings = try await sut.settings()

        #expect(settings.deviceLoggedOut == ChannelSwitches(email: false, push: true))
        #expect(await client.endpoints as? [NotificationEndpoint] == [.settings])
    }

    @Test func givenSettingsFixture_whenUpdateSettings_thenSendsTheMatrixAndReturnsTheSavedOne() async throws {
        let client = APIClientMock(result: .success(try Fixture.data("notification-settings")))
        let sut = DefaultNotificationNetworkService(apiClient: client, decoder: JSONDecoder())
        let sent = NotificationSettings(newSignIn: .allOn, deviceLoggedOut: .allOn)

        let saved = try await sut.updateSettings(sent)

        #expect(saved.deviceLoggedOut.email == false)
        #expect(await client.endpoints as? [NotificationEndpoint] == [.updateSettings(sent)])
    }

    @Test func givenInvalidInput_whenUpdateSettings_thenThrowsInvalidInput() async throws {
        let code = try JSONDecoder().decode([String: String].self, from: Fixture.data("error-invalid-input"))["code"]
        let client = APIClientMock(result: .failure(.httpStatus(400, code: code)))
        let sut = DefaultNotificationNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.invalidInput) {
            _ = try await sut.updateSettings(NotificationSettings(newSignIn: .allOn, deviceLoggedOut: .allOn))
        }
    }

    @Test func givenSessionExpired_whenNotifications_thenThrowsSessionExpired() async throws {
        let client = APIClientMock(result: .failure(.httpStatus(401, code: "session_expired")))
        let sut = DefaultNotificationNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.sessionExpired) { _ = try await sut.notifications() }
    }

    @Test func givenOtherUnauthorized_whenNotifications_thenThrowsSignedOut() async throws {
        let client = APIClientMock(result: .failure(.httpStatus(401, code: "unauthenticated")))
        let sut = DefaultNotificationNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.signedOut) { _ = try await sut.notifications() }
    }

    @Test func givenTransportError_whenMarkAllRead_thenThrowsTransport() async {
        let client = APIClientMock(result: .failure(.transport(URLError(.notConnectedToInternet))))
        let sut = DefaultNotificationNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.transport) { try await sut.markAllRead() }
    }

    @Test func givenUndecodableBody_whenNotifications_thenThrowsUnexpected() async {
        let client = APIClientMock(result: .success(Data("nope".utf8)))
        let sut = DefaultNotificationNetworkService(apiClient: client, decoder: JSONDecoder())

        await #expect(throws: AuthError.unexpected) { _ = try await sut.notifications() }
    }
}
