import Foundation
import Testing
@testable import Harness

struct NotificationRepositoryTests {
    private static let stored = Session(token: "tok_abc123", email: "ada@example.com")
    private static let list = NotificationList(items: [.fixture()], unreadCount: 1)

    /// The notification repository ends a rejected session through the user repository, the single owner of the sign-out reason.
    static func makeSUT(
        service: NotificationNetworkServiceMock,
        storage: any SessionStorage
    ) -> (sut: DefaultNotificationRepository, users: DefaultUserRepository) {
        let users = DefaultUserRepository(networkService: UserNetworkServiceMock(), eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())
        return (DefaultNotificationRepository(networkService: service, storage: storage, userRepository: users), users)
    }

    enum List {
        @Test static func givenList_whenNotifications_thenReturnsItAndKeepsTheSession() async throws {
            let service = NotificationNetworkServiceMock(listResult: .success(NotificationRepositoryTests.list))
            let storage = SessionStorageMock(session: NotificationRepositoryTests.stored)
            let sut = NotificationRepositoryTests.makeSUT(service: service, storage: storage).sut

            let list = try await sut.notifications()

            #expect(list == NotificationRepositoryTests.list)
            #expect(await service.calls == [.notifications])
            #expect(await storage.session == NotificationRepositoryTests.stored)
        }

        @Test static func givenSessionExpired_whenNotifications_thenThrowsAndEndsTheSession() async {
            let service = NotificationNetworkServiceMock(listResult: .failure(.sessionExpired))
            let storage = SessionStorageMock(session: NotificationRepositoryTests.stored)
            let sut = NotificationRepositoryTests.makeSUT(service: service, storage: storage).sut

            await #expect(throws: AuthError.sessionExpired) { _ = try await sut.notifications() }
            #expect(await storage.session == nil)
        }

        /// D58: the reason is recorded by the one owner of the session end, so Log in explains it.
        @Test static func givenSessionExpired_whenNotifications_thenRecordsTheSessionExpiredReason() async {
            let service = NotificationNetworkServiceMock(listResult: .failure(.sessionExpired))
            let storage = SessionStorageMock(session: NotificationRepositoryTests.stored)
            let (sut, users) = NotificationRepositoryTests.makeSUT(service: service, storage: storage)

            _ = try? await sut.notifications()

            #expect(await users.consumeSignOutReason() == .sessionExpired)
        }

        @Test static func givenSignedOut_whenNotifications_thenRecordsNoReason() async {
            let service = NotificationNetworkServiceMock(listResult: .failure(.signedOut))
            let storage = SessionStorageMock(session: NotificationRepositoryTests.stored)
            let (sut, users) = NotificationRepositoryTests.makeSUT(service: service, storage: storage)

            _ = try? await sut.notifications()

            #expect(await storage.session == nil)
            #expect(await users.consumeSignOutReason() == nil)
        }

        @Test static func givenSignedOut_whenMarkAllRead_thenThrowsAndEndsTheSession() async {
            let service = NotificationNetworkServiceMock(markReadResult: .failure(.signedOut))
            let storage = SessionStorageMock(session: NotificationRepositoryTests.stored)
            let sut = NotificationRepositoryTests.makeSUT(service: service, storage: storage).sut

            await #expect(throws: AuthError.signedOut) { try await sut.markAllRead() }
            #expect(await storage.session == nil)
        }

        @Test static func givenTransportError_whenNotifications_thenThrowsAndKeepsTheSession() async {
            let service = NotificationNetworkServiceMock(listResult: .failure(.transport))
            let storage = SessionStorageMock(session: NotificationRepositoryTests.stored)
            let sut = NotificationRepositoryTests.makeSUT(service: service, storage: storage).sut

            await #expect(throws: AuthError.transport) { _ = try await sut.notifications() }
            #expect(await storage.session == NotificationRepositoryTests.stored)
        }
    }

    enum MarkAllRead {
        @Test static func givenSuccess_whenMarkAllRead_thenCallsTheService() async throws {
            let service = NotificationNetworkServiceMock()
            let sut = NotificationRepositoryTests.makeSUT(service: service, storage: SessionStorageMock(session: NotificationRepositoryTests.stored)).sut

            try await sut.markAllRead()

            #expect(await service.calls == [.markAllRead])
        }
    }

    enum Settings {
        @Test static func givenSettings_whenSettings_thenReturnsThem() async throws {
            let expectedSettings = NotificationSettings(newSignIn: .allOn, deviceLoggedOut: ChannelSwitches(email: false, push: true))
            let service = NotificationNetworkServiceMock(settingsResult: .success(expectedSettings))
            let sut = NotificationRepositoryTests.makeSUT(service: service, storage: SessionStorageMock(session: NotificationRepositoryTests.stored)).sut

            let settings = try await sut.settings()

            #expect(settings == expectedSettings)
        }

        @Test static func givenMatrix_whenUpdateSettings_thenSendsItAndReturnsTheSavedOne() async throws {
            let service = NotificationNetworkServiceMock()
            let sut = NotificationRepositoryTests.makeSUT(service: service, storage: SessionStorageMock(session: NotificationRepositoryTests.stored)).sut
            let sent = NotificationSettings(newSignIn: ChannelSwitches(email: false, push: true), deviceLoggedOut: .allOn)

            _ = try await sut.updateSettings(sent)

            #expect(await service.calls == [.updateSettings(sent)])
        }

        @Test static func givenSessionExpired_whenUpdateSettings_thenThrowsAndEndsTheSession() async {
            let service = NotificationNetworkServiceMock(settingsResult: .failure(.sessionExpired))
            let storage = SessionStorageMock(session: NotificationRepositoryTests.stored)
            let sut = NotificationRepositoryTests.makeSUT(service: service, storage: storage).sut

            await #expect(throws: AuthError.sessionExpired) {
                _ = try await sut.updateSettings(NotificationSettings(newSignIn: .allOn, deviceLoggedOut: .allOn))
            }
            #expect(await storage.session == nil)
        }
    }

    /// A rejection that arrives after another account signed in must not end that account's session (D57).
    enum LateRejection {
        enum Operation: CaseIterable {
            case notifications, markAllRead, settings, updateSettings
        }

        @Test(arguments: [AuthError.sessionExpired, .signedOut], Operation.allCases)
        static func givenAnotherSessionSignedInMeanwhile_whenLateRejectionArrives_thenTheNewSessionIsKept(
            error: AuthError,
            operation: Operation
        ) async throws {
            let grace = Session(token: "tok_new", email: "grace@example.com")
            let service = NotificationNetworkServiceMock(
                listResult: .failure(error), markReadResult: .failure(error), settingsResult: .failure(error), holds: true
            )
            let storage = SessionStorageMock(session: NotificationRepositoryTests.stored)
            let (sut, users) = NotificationRepositoryTests.makeSUT(service: service, storage: storage)

            let call = Task {
                switch operation {
                case .notifications: _ = try await sut.notifications()
                case .markAllRead: try await sut.markAllRead()
                case .settings: _ = try await sut.settings()
                case .updateSettings: _ = try await sut.updateSettings(NotificationSettings(newSignIn: .allOn, deviceLoggedOut: .allOn))
                }
            }
            var started = service.heldCallStarted.makeAsyncIterator()
            await started.next()
            try await storage.save(grace)
            try await users.requestEmailChange(newEmail: .fixture("grace.new@example.com"), currentPassword: "secret")
            await service.release()
            _ = await call.result

            #expect(await storage.session == grace)
            #expect(await users.pendingEmailChange() == "grace.new@example.com")
            #expect(await users.consumeSignOutReason() == nil)
        }
    }
}
