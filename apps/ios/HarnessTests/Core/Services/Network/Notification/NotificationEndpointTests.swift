import Foundation
import Testing
@testable import Harness

struct NotificationEndpointTests {
    @Test func givenList_thenGetsAuthenticatedWithNoBody() {
        let sut = NotificationEndpoint.list

        #expect(sut.path == "/v1/users/me/notifications")
        #expect(sut.method == .get)
        #expect(sut.body == nil)
        #expect(sut.requiresAuthentication)
    }

    @Test func givenMarkAllRead_thenPostsAuthenticatedWithNoBody() {
        let sut = NotificationEndpoint.markAllRead

        #expect(sut.path == "/v1/users/me/notifications/read")
        #expect(sut.method == .post)
        #expect(sut.body == nil)
        #expect(sut.requiresAuthentication)
    }

    @Test func givenSettings_thenGetsAuthenticatedWithNoBody() {
        let sut = NotificationEndpoint.settings

        #expect(sut.path == "/v1/users/me/notification-settings")
        #expect(sut.method == .get)
        #expect(sut.body == nil)
        #expect(sut.requiresAuthentication)
    }

    @Test func givenUpdateSettings_thenPutsTheFullMatrix() throws {
        let settings = NotificationSettings(
            newSignIn: ChannelSwitches(email: true, push: false),
            deviceLoggedOut: ChannelSwitches(email: false, push: true)
        )
        let sut = NotificationEndpoint.updateSettings(settings)

        #expect(sut.path == "/v1/users/me/notification-settings")
        #expect(sut.method == .put)
        #expect(sut.requiresAuthentication)
        let body = try #require(sut.body)
        let json = try JSONDecoder().decode([String: [String: Bool]].self, from: body)
        #expect(json == ["newSignIn": ["email": true, "push": false], "deviceLoggedOut": ["email": false, "push": true]])
    }
}
