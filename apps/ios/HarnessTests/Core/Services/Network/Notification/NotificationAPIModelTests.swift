import Foundation
import Testing
@testable import Harness

struct NotificationAPIModelTests {
    @Test func givenListFixture_whenToModel_thenKeepsItemsInOrderAndTheUnreadCount() throws {
        let dto = try JSONDecoder().decode(NotificationListAPIModel.self, from: Fixture.data("notifications"))

        let list = try dto.toModel()

        #expect(list.unreadCount == 7)
        #expect(list.items.map(\.id) == [
            "7b1f6c1e-3f4a-4a54-9c1e-0d2a6b1f1001",
            "7b1f6c1e-3f4a-4a54-9c1e-0d2a6b1f1002",
            "7b1f6c1e-3f4a-4a54-9c1e-0d2a6b1f1003",
        ])
    }

    @Test func givenListFixture_whenToModel_thenMapsEachField() throws {
        let dto = try JSONDecoder().decode(NotificationListAPIModel.self, from: Fixture.data("notifications"))

        let items = try dto.toModel().items

        #expect(items[0] == NotificationItem(
            id: "7b1f6c1e-3f4a-4a54-9c1e-0d2a6b1f1001",
            kind: .newSignIn,
            deviceLabel: "Chrome on macOS",
            actorDeviceLabel: nil,
            createdAt: Date(timeIntervalSince1970: 1_797_084_120),
            isRead: false
        ))
        #expect(items[1].kind == .deviceLoggedOut)
        #expect(items[1].actorDeviceLabel == "Safari on macOS")
        // No fractional seconds in the text.
        #expect(items[1].createdAt == Date(timeIntervalSince1970: 1_797_066_900))
        #expect(items[2].deviceLabel == nil)
        #expect(items[2].isRead)
    }

    @Test func givenUnknownType_whenToModel_thenTheItemIsDropped() throws {
        let body = Data(#"{"items":[{"id":"a","type":"something_new","deviceLabel":null,"actorDeviceLabel":null,"createdAt":"2026-12-12T14:02:00.000Z","read":false},{"id":"b","type":"new_sign_in","deviceLabel":null,"actorDeviceLabel":null,"createdAt":"2026-12-12T14:02:00.000Z","read":false}],"unreadCount":2}"#.utf8)
        let dto = try JSONDecoder().decode(NotificationListAPIModel.self, from: body)

        let list = try dto.toModel()

        #expect(list.items.map(\.id) == ["b"])
        #expect(list.unreadCount == 2)
    }

    @Test func givenSettingsFixture_whenToModel_thenMapsEverySwitch() throws {
        let dto = try JSONDecoder().decode(NotificationSettingsAPIModel.self, from: Fixture.data("notification-settings"))

        let settings = try dto.toModel()

        #expect(settings == NotificationSettings(
            newSignIn: ChannelSwitches(email: true, push: true),
            deviceLoggedOut: ChannelSwitches(email: false, push: true)
        ))
    }
}
