import Foundation
import Testing
@testable import Harness

struct UserRepositoryTests {
    private static let stored = Session(token: "tok_abc123", email: "ada@example.com")

    enum CurrentUser {
        @Test static func givenStoredSession_whenCurrentUser_thenReturnsEmail() async {
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: UserNetworkServiceMock(), storage: storage)

            #expect(await sut.currentUser() == User(email: "ada@example.com"))
        }

        @Test static func givenNoSession_whenCurrentUser_thenNil() async {
            let sut = DefaultUserRepository(networkService: UserNetworkServiceMock(), storage: SessionStorageMock())

            #expect(await sut.currentUser() == nil)
        }

        @Test static func givenStorageReadErrorAndStoredEmail_whenCurrentUser_thenReturnsUserAndKeepsSession() async {
            let storage = SessionStorageMock(session: UserRepositoryTests.stored, loadError: SessionStorageMockError.unreadable)
            let sut = DefaultUserRepository(networkService: UserNetworkServiceMock(), storage: storage)

            #expect(await sut.currentUser() == User(email: "ada@example.com"))
            #expect(await storage.clearCount == 0)
        }

        @Test static func givenStorageReadErrorAndNoStoredEmail_whenCurrentUser_thenNil() async {
            let storage = SessionStorageMock(loadError: SessionStorageMockError.unreadable)
            let sut = DefaultUserRepository(networkService: UserNetworkServiceMock(), storage: storage)

            #expect(await sut.currentUser() == nil)
            #expect(await storage.clearCount == 0)
        }
    }

    enum Refresh {
        @Test static func givenValidSession_whenRefresh_thenReturnsUserAndKeepsSession() async throws {
            let service = UserNetworkServiceMock()
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, storage: storage)

            let user = try await sut.refreshCurrentUser()

            #expect(user == User(email: "ada@example.com"))
            #expect(await service.calls == [.me])
            #expect(await storage.session == UserRepositoryTests.stored)
        }

        @Test static func givenSessionExpired_whenRefresh_thenThrowsExpiredAndClears() async {
            let service = UserNetworkServiceMock(meResult: .failure(.sessionExpired))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, storage: storage)

            await #expect(throws: AuthError.sessionExpired) { _ = try await sut.refreshCurrentUser() }
            #expect(await storage.session == nil)
        }

        @Test static func givenOtherUnauthorized_whenRefresh_thenThrowsSignedOutAndClears() async {
            let service = UserNetworkServiceMock(meResult: .failure(.signedOut))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, storage: storage)

            await #expect(throws: AuthError.signedOut) { _ = try await sut.refreshCurrentUser() }
            #expect(await storage.session == nil)
        }

        @Test static func givenTransportError_whenRefresh_thenThrowsTransportAndKeepsSession() async {
            let service = UserNetworkServiceMock(meResult: .failure(.transport))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, storage: storage)

            await #expect(throws: AuthError.transport) { _ = try await sut.refreshCurrentUser() }
            #expect(await storage.session == UserRepositoryTests.stored)
        }

        @Test static func givenStorageReadError_whenRefresh_thenThrowsTransportAndKeepsSession() async {
            let service = UserNetworkServiceMock()
            let storage = SessionStorageMock(session: UserRepositoryTests.stored, loadError: SessionStorageMockError.unreadable)
            let sut = DefaultUserRepository(networkService: service, storage: storage)

            await #expect(throws: AuthError.transport) { _ = try await sut.refreshCurrentUser() }
            #expect(await storage.clearCount == 0)
            #expect(await storage.session == UserRepositoryTests.stored)
            #expect(await service.calls.isEmpty)
        }

        @Test static func givenNoSession_whenRefresh_thenThrowsSignedOutWithoutCall() async {
            let service = UserNetworkServiceMock()
            let sut = DefaultUserRepository(networkService: service, storage: SessionStorageMock())

            await #expect(throws: AuthError.signedOut) { _ = try await sut.refreshCurrentUser() }
            #expect(await service.calls.isEmpty)
        }
    }

    enum SignOutReasonTests {
        @Test static func givenSessionExpired_whenConsume_thenReturnsExpiredOnceThenNil() async {
            let service = UserNetworkServiceMock(meResult: .failure(.sessionExpired))
            let sut = DefaultUserRepository(networkService: service, storage: SessionStorageMock(session: UserRepositoryTests.stored))
            _ = try? await sut.refreshCurrentUser()

            #expect(await sut.consumeSignOutReason() == .sessionExpired)
            #expect(await sut.consumeSignOutReason() == nil)
        }

        @Test static func givenSignedOut_whenConsume_thenNil() async {
            let service = UserNetworkServiceMock(meResult: .failure(.signedOut))
            let sut = DefaultUserRepository(networkService: service, storage: SessionStorageMock(session: UserRepositoryTests.stored))
            _ = try? await sut.refreshCurrentUser()

            #expect(await sut.consumeSignOutReason() == nil)
        }

        @Test static func givenTransportError_whenConsume_thenNil() async {
            let service = UserNetworkServiceMock(meResult: .failure(.transport))
            let sut = DefaultUserRepository(networkService: service, storage: SessionStorageMock(session: UserRepositoryTests.stored))
            _ = try? await sut.refreshCurrentUser()

            #expect(await sut.consumeSignOutReason() == nil)
        }

        /// Log in reads the reason as soon as signed out is published, so it is recorded before the clear (D58).
        @Test static func givenSessionExpired_whenConsumedWhileTheClearPublishes_thenReturnsExpired() async {
            let service = UserNetworkServiceMock(meResult: .failure(.sessionExpired))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored, holds: .clear)
            let sut = DefaultUserRepository(networkService: service, storage: storage)

            let refresh = Task { try await sut.refreshCurrentUser() }
            var started = storage.heldCallStarted.makeAsyncIterator()
            await started.next()
            let reason = await sut.consumeSignOutReason()
            await storage.release()
            _ = await refresh.result

            #expect(reason == .sessionExpired)
        }

        @Test static func givenNothingRefreshed_whenConsume_thenNil() async {
            let sut = DefaultUserRepository(networkService: UserNetworkServiceMock(), storage: SessionStorageMock())

            #expect(await sut.consumeSignOutReason() == nil)
        }
    }

    /// Run against the real storage actor, which owns the generation guard (D57).
    enum LateRefresh {
        @Test static func givenLogOutAndLogInDuringRefresh_whenLateExpiredArrives_thenNewerSessionIsKept() async throws {
            let bob = Session(token: "tok_bob", email: "bob@example.com")
            let service = UserNetworkServiceMock(meResult: .failure(.sessionExpired), holds: true)
            let storage = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: "harness.tests.\(UUID().uuidString)")
            try await storage.save(UserRepositoryTests.stored)
            let auth = DefaultAuthRepository(networkService: AuthNetworkServiceMock(sessionResult: .success(bob)), storage: storage)
            let sut = DefaultUserRepository(networkService: service, storage: storage)

            let refresh = Task { try await sut.refreshCurrentUser() }
            var started = service.heldCallStarted.makeAsyncIterator()
            await started.next()
            await auth.logOut()
            try await auth.logIn(email: .fixture("bob@example.com"), password: "secret123")
            await service.release()
            _ = await refresh.result

            #expect(try await storage.load() == bob)
            #expect(await sut.consumeSignOutReason() == nil)
        }

        @Test static func givenLogOutAndLogInDuringStorageLoad_whenLateExpiredArrives_thenNewerSessionIsKept() async throws {
            let bob = Session(token: "tok_bob", email: "bob@example.com")
            let service = UserNetworkServiceMock(meResult: .failure(.sessionExpired))
            let storage = SessionStorageMock(session: UserRepositoryTests.stored, holds: .firstLoad)
            let auth = DefaultAuthRepository(networkService: AuthNetworkServiceMock(sessionResult: .success(bob)), storage: storage)
            let sut = DefaultUserRepository(networkService: service, storage: storage)

            let refresh = Task { try await sut.refreshCurrentUser() }
            var started = storage.heldCallStarted.makeAsyncIterator()
            await started.next()
            await auth.logOut()
            try await auth.logIn(email: .fixture("bob@example.com"), password: "secret123")
            await storage.release()
            _ = await refresh.result

            #expect(await storage.session == bob)
        }

        @Test static func givenNoNewSession_whenLateExpiredArrives_thenStoredSessionIsStillCleared() async {
            let service = UserNetworkServiceMock(meResult: .failure(.sessionExpired), holds: true)
            let storage = SessionStorageMock(session: UserRepositoryTests.stored)
            let sut = DefaultUserRepository(networkService: service, storage: storage)

            let refresh = Task { try await sut.refreshCurrentUser() }
            var started = service.heldCallStarted.makeAsyncIterator()
            await started.next()
            await service.release()
            _ = await refresh.result

            #expect(await storage.session == nil)
        }
    }
}
