import Foundation
import Testing
@testable import Harness

struct SessionRepositoryTests {
    private static let stored = Session(token: "tok_abc123", email: "ada@example.com")

    /// The session repository ends a rejected session through the user repository, the single owner of the sign-out reason.
    static func makeSUT(
        service: SessionNetworkServiceMock,
        storage: any SessionStorage
    ) -> (sut: DefaultSessionRepository, users: DefaultUserRepository) {
        let users = DefaultUserRepository(
            networkService: UserNetworkServiceMock(), eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock()
        )
        return (DefaultSessionRepository(networkService: service, storage: storage, userRepository: users), users)
    }

    enum Success {
        @Test static func givenSession_whenDevices_thenReturnsThemAndKeepsSession() async throws {
            let list = [Device.fixture(id: "a", isCurrent: true), .fixture(id: "b")]
            let service = SessionNetworkServiceMock(sessionsResult: .success(list))
            let storage = SessionStorageMock(session: SessionRepositoryTests.stored)
            let sut = SessionRepositoryTests.makeSUT(service: service, storage: storage).sut

            let devices = try await sut.devices()

            #expect(devices == list)
            #expect(await service.calls == [.sessions])
            #expect(await storage.session == SessionRepositoryTests.stored)
        }

        @Test static func givenSession_whenLogOutDevice_thenSendsItsIdAndKeepsSession() async throws {
            let service = SessionNetworkServiceMock()
            let storage = SessionStorageMock(session: SessionRepositoryTests.stored)
            let sut = SessionRepositoryTests.makeSUT(service: service, storage: storage).sut

            try await sut.logOutDevice(id: "b")

            #expect(await service.calls == [.logOutSession(id: "b")])
            #expect(await storage.session == SessionRepositoryTests.stored)
        }

        @Test static func givenSession_whenLogOutOtherDevices_thenCallsTheRouteAndKeepsSession() async throws {
            let service = SessionNetworkServiceMock()
            let storage = SessionStorageMock(session: SessionRepositoryTests.stored)
            let sut = SessionRepositoryTests.makeSUT(service: service, storage: storage).sut

            try await sut.logOutOtherDevices()

            #expect(await service.calls == [.logOutOtherSessions])
            #expect(await storage.session == SessionRepositoryTests.stored)
        }
    }

    enum Rejection {
        @Test static func givenSessionExpired_whenDevices_thenThrowsAndEndsSessionAsExpired() async {
            let service = SessionNetworkServiceMock(sessionsResult: .failure(.sessionExpired))
            let storage = SessionStorageMock(session: SessionRepositoryTests.stored)
            let (sut, users) = SessionRepositoryTests.makeSUT(service: service, storage: storage)

            await #expect(throws: AuthError.sessionExpired) { _ = try await sut.devices() }
            #expect(await storage.session == nil)
            #expect(await users.consumeSignOutReason() == .sessionExpired)
        }

        @Test static func givenSignedOut_whenLogOutDevice_thenThrowsAndEndsSessionSilently() async {
            let service = SessionNetworkServiceMock(changeResult: .failure(.signedOut))
            let storage = SessionStorageMock(session: SessionRepositoryTests.stored)
            let (sut, users) = SessionRepositoryTests.makeSUT(service: service, storage: storage)

            await #expect(throws: AuthError.signedOut) { try await sut.logOutDevice(id: "b") }
            #expect(await storage.session == nil)
            #expect(await users.consumeSignOutReason() == nil)
        }

        @Test static func givenSessionExpired_whenLogOutOtherDevices_thenThrowsAndEndsSessionAsExpired() async {
            let service = SessionNetworkServiceMock(changeResult: .failure(.sessionExpired))
            let storage = SessionStorageMock(session: SessionRepositoryTests.stored)
            let (sut, users) = SessionRepositoryTests.makeSUT(service: service, storage: storage)

            await #expect(throws: AuthError.sessionExpired) { try await sut.logOutOtherDevices() }
            #expect(await storage.session == nil)
            #expect(await users.consumeSignOutReason() == .sessionExpired)
        }

        @Test(arguments: [AuthError.transport, .tooManyAttempts, .unexpected])
        static func givenOtherFailure_whenDeviceCalls_thenThrowsAndKeepsSession(error: AuthError) async {
            let service = SessionNetworkServiceMock(sessionsResult: .failure(error), changeResult: .failure(error))
            let storage = SessionStorageMock(session: SessionRepositoryTests.stored)
            let (sut, users) = SessionRepositoryTests.makeSUT(service: service, storage: storage)

            await #expect(throws: error) { _ = try await sut.devices() }
            await #expect(throws: error) { try await sut.logOutDevice(id: "b") }
            await #expect(throws: error) { try await sut.logOutOtherDevices() }
            #expect(await storage.session == SessionRepositoryTests.stored)
            #expect(await users.consumeSignOutReason() == nil)
        }
    }

    /// A rejection that arrives after another account signed in must not end that account's session.
    enum LateRejection {
        enum Operation: CaseIterable {
            case devices, logOutDevice, logOutOtherDevices
        }

        @Test(arguments: [AuthError.sessionExpired, .signedOut], Operation.allCases)
        static func givenAnotherSessionSignedInMeanwhile_whenLateRejectionArrives_thenTheNewSessionIsKept(
            error: AuthError,
            operation: Operation
        ) async throws {
            let grace = Session(token: "tok_new", email: "grace@example.com")
            let service = SessionNetworkServiceMock(sessionsResult: .failure(error), changeResult: .failure(error), holds: true)
            let storage = SessionStorageMock(session: SessionRepositoryTests.stored)
            let (sut, users) = SessionRepositoryTests.makeSUT(service: service, storage: storage)

            let call = Task {
                switch operation {
                case .devices: _ = try await sut.devices()
                case .logOutDevice: try await sut.logOutDevice(id: "b")
                case .logOutOtherDevices: try await sut.logOutOtherDevices()
                }
            }
            var started = service.heldCallStarted.makeAsyncIterator()
            await started.next()
            try await storage.save(grace)
            await service.release()
            _ = await call.result

            #expect(await storage.session == grace)
            #expect(await users.consumeSignOutReason() == nil)
        }
    }
}
