import Foundation
import Testing
@testable import Harness

struct PasskeyRepositoryTests {
    private static let stored = Session(token: "tok_abc123", email: "ada@example.com")

    /// The passkey repository ends a rejected session through the user repository, the single owner of the sign-out reason.
    static func makeSUT(
        service: PasskeyNetworkServiceMock,
        storage: any SessionStorage
    ) -> (sut: DefaultPasskeyRepository, users: DefaultUserRepository) {
        let users = DefaultUserRepository(
            networkService: UserNetworkServiceMock(), eventService: EventNetworkServiceMock(), storage: storage, uploadService: AvatarUploadServiceMock()
        )
        return (DefaultPasskeyRepository(networkService: service, storage: storage, userRepository: users), users)
    }

    @Test static func givenPasskeys_whenTwoFactorStatus_thenReturnsItAndKeepsSession() async throws {
        let service = PasskeyNetworkServiceMock(twoFactorResult: .success(TwoFactorStatus(passkeyCount: 2)))
        let storage = SessionStorageMock(session: PasskeyRepositoryTests.stored)
        let sut = PasskeyRepositoryTests.makeSUT(service: service, storage: storage).sut

        let status = try await sut.twoFactorStatus()

        #expect(status == TwoFactorStatus(passkeyCount: 2))
        #expect(await service.calls == [.twoFactorStatus])
        #expect(await storage.session == PasskeyRepositoryTests.stored)
    }

    @Test static func givenSessionExpired_whenTwoFactorStatus_thenThrowsAndEndsSessionAsExpired() async {
        let service = PasskeyNetworkServiceMock(twoFactorResult: .failure(.sessionExpired))
        let storage = SessionStorageMock(session: PasskeyRepositoryTests.stored)
        let (sut, users) = PasskeyRepositoryTests.makeSUT(service: service, storage: storage)

        await #expect(throws: AuthError.sessionExpired) { _ = try await sut.twoFactorStatus() }
        #expect(await storage.session == nil)
        #expect(await users.consumeSignOutReason() == .sessionExpired)
    }

    @Test static func givenSignedOut_whenTwoFactorStatus_thenThrowsAndEndsSessionSilently() async {
        let service = PasskeyNetworkServiceMock(twoFactorResult: .failure(.signedOut))
        let storage = SessionStorageMock(session: PasskeyRepositoryTests.stored)
        let (sut, users) = PasskeyRepositoryTests.makeSUT(service: service, storage: storage)

        await #expect(throws: AuthError.signedOut) { _ = try await sut.twoFactorStatus() }
        #expect(await storage.session == nil)
        #expect(await users.consumeSignOutReason() == nil)
    }

    @Test static func givenTransportFailure_whenTwoFactorStatus_thenThrowsAndKeepsSession() async {
        let service = PasskeyNetworkServiceMock(twoFactorResult: .failure(.transport))
        let storage = SessionStorageMock(session: PasskeyRepositoryTests.stored)
        let sut = PasskeyRepositoryTests.makeSUT(service: service, storage: storage).sut

        await #expect(throws: AuthError.transport) { _ = try await sut.twoFactorStatus() }
        #expect(await storage.session == PasskeyRepositoryTests.stored)
    }

    /// A rejection that arrives after another account signed in must not end that account's session.
    @Test(arguments: [AuthError.sessionExpired, .signedOut])
    static func givenAnotherSessionSignedInMeanwhile_whenLateRejectionArrives_thenTheNewSessionIsKept(error: AuthError) async throws {
        let grace = Session(token: "tok_new", email: "grace@example.com")
        let service = PasskeyNetworkServiceMock(twoFactorResult: .failure(error), holds: true)
        let storage = SessionStorageMock(session: PasskeyRepositoryTests.stored)
        let (sut, users) = PasskeyRepositoryTests.makeSUT(service: service, storage: storage)

        let call = Task { _ = try await sut.twoFactorStatus() }
        var started = service.heldCallStarted.makeAsyncIterator()
        await started.next()
        try await storage.save(grace)
        await service.release()
        _ = await call.result

        #expect(await storage.session == grace)
        #expect(await users.consumeSignOutReason() == nil)
    }
}
