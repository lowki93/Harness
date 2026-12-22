import Foundation
import Testing
@testable import Harness

struct StravaRepositoryTests {
    private static let stored = Session(token: "tok_abc123", email: "ada@example.com")

    /// The Strava repository ends a rejected session through the user repository, the single owner of the sign-out reason.
    static func makeSUT(
        service: StravaNetworkServiceMock,
        storage: any SessionStorage
    ) -> (sut: DefaultStravaRepository, users: DefaultUserRepository) {
        let users = DefaultUserRepository(networkService: UserNetworkServiceMock(), eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock())
        return (DefaultStravaRepository(networkService: service, storage: storage, userRepository: users), users)
    }

    enum Status {
        @Test static func givenConnected_whenStatus_thenReturnsItAndKeepsTheSession() async throws {
            let service = StravaNetworkServiceMock(statusResult: .success(.connected))
            let storage = SessionStorageMock(session: StravaRepositoryTests.stored)
            let sut = StravaRepositoryTests.makeSUT(service: service, storage: storage).sut

            let status = try await sut.status()

            #expect(status == .connected)
            #expect(await service.calls == [.status])
            #expect(await storage.session == StravaRepositoryTests.stored)
        }

        @Test static func givenSessionExpired_whenStatus_thenThrowsEndsTheSessionAndRecordsTheReason() async {
            let service = StravaNetworkServiceMock(statusResult: .failure(.sessionExpired))
            let storage = SessionStorageMock(session: StravaRepositoryTests.stored)
            let (sut, users) = StravaRepositoryTests.makeSUT(service: service, storage: storage)

            await #expect(throws: AuthError.sessionExpired) { _ = try await sut.status() }
            #expect(await storage.session == nil)
            #expect(await users.consumeSignOutReason() == .sessionExpired)
        }

        @Test static func givenSignedOut_whenStatus_thenThrowsAndEndsTheSessionSilently() async {
            let service = StravaNetworkServiceMock(statusResult: .failure(.signedOut))
            let storage = SessionStorageMock(session: StravaRepositoryTests.stored)
            let (sut, users) = StravaRepositoryTests.makeSUT(service: service, storage: storage)

            await #expect(throws: AuthError.signedOut) { _ = try await sut.status() }
            #expect(await storage.session == nil)
            #expect(await users.consumeSignOutReason() == nil)
        }

        @Test(arguments: [AuthError.stravaUnavailable, .transport, .stravaConnectionEnded])
        static func givenStravaFailure_whenStatus_thenThrowsAndKeepsTheSession(error: AuthError) async {
            let service = StravaNetworkServiceMock(statusResult: .failure(error))
            let storage = SessionStorageMock(session: StravaRepositoryTests.stored)
            let sut = StravaRepositoryTests.makeSUT(service: service, storage: storage).sut

            await #expect(throws: error) { _ = try await sut.status() }
            #expect(await storage.session == StravaRepositoryTests.stored)
        }
    }

    enum Connect {
        @Test static func givenCodeAndScope_whenConnect_thenSendsThemAndKeepsTheSession() async throws {
            let service = StravaNetworkServiceMock()
            let storage = SessionStorageMock(session: StravaRepositoryTests.stored)
            let sut = StravaRepositoryTests.makeSUT(service: service, storage: storage).sut

            try await sut.connect(code: "c1", scope: "s1")

            #expect(await service.calls == [.connect(code: "c1", scope: "s1")])
            #expect(await storage.session == StravaRepositoryTests.stored)
        }

        @Test static func givenScopeMissing_whenConnect_thenThrowsAndKeepsTheSession() async {
            let service = StravaNetworkServiceMock(connectResult: .failure(.stravaScopeMissing))
            let storage = SessionStorageMock(session: StravaRepositoryTests.stored)
            let sut = StravaRepositoryTests.makeSUT(service: service, storage: storage).sut

            await #expect(throws: AuthError.stravaScopeMissing) { try await sut.connect(code: "c1", scope: "s1") }
            #expect(await storage.session == StravaRepositoryTests.stored)
        }

        @Test static func givenSignedOut_whenConnect_thenThrowsAndEndsTheSession() async {
            let service = StravaNetworkServiceMock(connectResult: .failure(.signedOut))
            let storage = SessionStorageMock(session: StravaRepositoryTests.stored)
            let sut = StravaRepositoryTests.makeSUT(service: service, storage: storage).sut

            await #expect(throws: AuthError.signedOut) { try await sut.connect(code: "c1", scope: "s1") }
            #expect(await storage.session == nil)
        }
    }

    enum Disconnect {
        @Test static func givenConnection_whenDisconnect_thenDeletesItAndKeepsTheSession() async throws {
            let service = StravaNetworkServiceMock()
            let storage = SessionStorageMock(session: StravaRepositoryTests.stored)
            let sut = StravaRepositoryTests.makeSUT(service: service, storage: storage).sut

            try await sut.disconnect()

            #expect(await service.calls == [.disconnect])
            #expect(await storage.session == StravaRepositoryTests.stored)
        }

        @Test static func givenSessionExpired_whenDisconnect_thenThrowsAndEndsTheSession() async {
            let service = StravaNetworkServiceMock(disconnectResult: .failure(.sessionExpired))
            let storage = SessionStorageMock(session: StravaRepositoryTests.stored)
            let sut = StravaRepositoryTests.makeSUT(service: service, storage: storage).sut

            await #expect(throws: AuthError.sessionExpired) { try await sut.disconnect() }
            #expect(await storage.session == nil)
        }
    }
}
