import Foundation
import Testing
@testable import Harness

struct NotificationRepositoryTests {
    private static let stored = Session(token: "tok_abc123", email: "ada@example.com")
    private static let list = NotificationList(items: [.fixture()], unreadCount: 1)

    enum List {
        @Test static func givenList_whenNotifications_thenReturnsItAndKeepsTheSession() async throws {
            let service = NotificationNetworkServiceMock(listResult: .success(NotificationRepositoryTests.list))
            let storage = SessionStorageMock(session: NotificationRepositoryTests.stored)
            let sut = DefaultNotificationRepository(networkService: service, storage: storage)

            let list = try await sut.notifications()

            #expect(list == NotificationRepositoryTests.list)
            #expect(await service.calls == [.notifications])
            #expect(await storage.session == NotificationRepositoryTests.stored)
        }

        @Test static func givenSessionExpired_whenNotifications_thenThrowsAndEndsTheSession() async {
            let service = NotificationNetworkServiceMock(listResult: .failure(.sessionExpired))
            let storage = SessionStorageMock(session: NotificationRepositoryTests.stored)
            let sut = DefaultNotificationRepository(networkService: service, storage: storage)

            await #expect(throws: AuthError.sessionExpired) { _ = try await sut.notifications() }
            #expect(await storage.session == nil)
        }

        @Test static func givenSignedOut_whenMarkAllRead_thenThrowsAndEndsTheSession() async {
            let service = NotificationNetworkServiceMock(markReadResult: .failure(.signedOut))
            let storage = SessionStorageMock(session: NotificationRepositoryTests.stored)
            let sut = DefaultNotificationRepository(networkService: service, storage: storage)

            await #expect(throws: AuthError.signedOut) { try await sut.markAllRead() }
            #expect(await storage.session == nil)
        }

        @Test static func givenTransportError_whenNotifications_thenThrowsAndKeepsTheSession() async {
            let service = NotificationNetworkServiceMock(listResult: .failure(.transport))
            let storage = SessionStorageMock(session: NotificationRepositoryTests.stored)
            let sut = DefaultNotificationRepository(networkService: service, storage: storage)

            await #expect(throws: AuthError.transport) { _ = try await sut.notifications() }
            #expect(await storage.session == NotificationRepositoryTests.stored)
        }
    }

    enum MarkAllRead {
        @Test static func givenSuccess_whenMarkAllRead_thenCallsTheService() async throws {
            let service = NotificationNetworkServiceMock()
            let sut = DefaultNotificationRepository(networkService: service, storage: SessionStorageMock(session: NotificationRepositoryTests.stored))

            try await sut.markAllRead()

            #expect(await service.calls == [.markAllRead])
        }
    }

    enum Settings {
        @Test static func givenSettings_whenSettings_thenReturnsThem() async throws {
            let expectedSettings = NotificationSettings(newSignIn: .allOn, deviceLoggedOut: ChannelSwitches(email: false, push: true))
            let service = NotificationNetworkServiceMock(settingsResult: .success(expectedSettings))
            let sut = DefaultNotificationRepository(networkService: service, storage: SessionStorageMock(session: NotificationRepositoryTests.stored))

            let settings = try await sut.settings()

            #expect(settings == expectedSettings)
        }

        @Test static func givenMatrix_whenUpdateSettings_thenSendsItAndReturnsTheSavedOne() async throws {
            let service = NotificationNetworkServiceMock()
            let sut = DefaultNotificationRepository(networkService: service, storage: SessionStorageMock(session: NotificationRepositoryTests.stored))
            let sent = NotificationSettings(newSignIn: ChannelSwitches(email: false, push: true), deviceLoggedOut: .allOn)

            _ = try await sut.updateSettings(sent)

            #expect(await service.calls == [.updateSettings(sent)])
        }

        @Test static func givenSessionExpired_whenUpdateSettings_thenThrowsAndEndsTheSession() async {
            let service = NotificationNetworkServiceMock(settingsResult: .failure(.sessionExpired))
            let storage = SessionStorageMock(session: NotificationRepositoryTests.stored)
            let sut = DefaultNotificationRepository(networkService: service, storage: storage)

            await #expect(throws: AuthError.sessionExpired) {
                _ = try await sut.updateSettings(NotificationSettings(newSignIn: .allOn, deviceLoggedOut: .allOn))
            }
            #expect(await storage.session == nil)
        }
    }
}
