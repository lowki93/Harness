import Foundation
import Testing
@testable import Harness

struct AuthRepositoryTests {
    private static let stored = Session(token: "tok_abc123", email: "ada@example.com")

    enum SignUp {
        @Test static func givenSuccess_whenSignUp_thenStoresTheSession() async throws {
            let service = AuthNetworkServiceMock()
            let storage = SessionStorageMock()
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))

            #expect(await storage.session == AuthRepositoryTests.stored)
            #expect(await service.calls == [.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))])
        }

        @Test static func givenServiceFailure_whenSignUp_thenRethrowsAndStoresNothing() async {
            let service = AuthNetworkServiceMock(sessionResult: .failure(.emailTaken))
            let storage = SessionStorageMock()
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            await #expect(throws: AuthError.emailTaken) {
                try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))
            }
            #expect(await storage.session == nil)
        }

        @Test static func givenStorageFailure_whenSignUp_thenThrowsUnexpected() async {
            let storage = SessionStorageMock(saveError: URLError(.cannotWriteToFile))
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), storage: storage)

            await #expect(throws: AuthError.unexpected) {
                try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))
            }
        }
    }

    enum LogIn {
        @Test static func givenSuccess_whenLogIn_thenStoresTheSession() async throws {
            let service = AuthNetworkServiceMock()
            let storage = SessionStorageMock()
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            try await sut.logIn(email: .fixture("a@b.co"), password: "secret123")

            #expect(await storage.session == AuthRepositoryTests.stored)
            #expect(await service.calls == [.logIn(email: .fixture("a@b.co"), password: "secret123")])
        }

        @Test static func givenWrongCredentials_whenLogIn_thenThrowsInvalidCredentialsAndStoresNothing() async {
            let service = AuthNetworkServiceMock(sessionResult: .failure(.invalidCredentials))
            let storage = SessionStorageMock()
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            await #expect(throws: AuthError.invalidCredentials) {
                try await sut.logIn(email: .fixture("a@b.co"), password: "bad")
            }
            #expect(await storage.session == nil)
        }

        @Test static func givenThrottled_whenLogIn_thenThrowsTooManyAttempts() async {
            let service = AuthNetworkServiceMock(sessionResult: .failure(.tooManyAttempts))
            let sut = DefaultAuthRepository(networkService: service, storage: SessionStorageMock())

            await #expect(throws: AuthError.tooManyAttempts) {
                try await sut.logIn(email: .fixture("a@b.co"), password: "bad")
            }
        }
    }

    enum LogOut {
        @Test static func givenStoredSession_whenLogOut_thenCallsAPIAndClears() async {
            let service = AuthNetworkServiceMock()
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored)
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            await sut.logOut()

            #expect(await service.calls == [.logOut])
            #expect(await storage.session == nil)
        }

        @Test static func givenAPIFailure_whenLogOut_thenStillClears() async {
            let service = AuthNetworkServiceMock(logOutResult: .failure(.transport))
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored)
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            await sut.logOut()

            #expect(await storage.session == nil)
        }

        @Test static func givenHTTPError_whenLogOut_thenStillClears() async {
            let service = AuthNetworkServiceMock(logOutResult: .failure(.signedOut))
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored)
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            await sut.logOut()

            #expect(await service.calls == [.logOut])
            #expect(await storage.session == nil)
        }

        @Test static func givenNoSession_whenLogOut_thenNoCallAndStillClears() async {
            let service = AuthNetworkServiceMock()
            let storage = SessionStorageMock()
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            await sut.logOut()

            #expect(await service.calls.isEmpty)
            #expect(await storage.clearCount == 1)
        }

        @Test static func givenStorageReadError_whenLogOut_thenStillClears() async {
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored, loadError: SessionStorageMockError.unreadable)
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), storage: storage)

            await sut.logOut()

            #expect(await storage.session == nil)
        }
    }

    enum LogOutOrder {
        @Test static func givenStoredSession_whenLogOutCallIsInFlight_thenLocalSessionIsStillStored() async {
            let service = AuthNetworkServiceMock(holds: .logOut)
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored)
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            let logOut = Task { await sut.logOut() }
            var started = service.heldCallStarted.makeAsyncIterator()
            await started.next()

            #expect(await storage.session == AuthRepositoryTests.stored)
            #expect(await service.calls == [.logOut])

            await service.release()
            await logOut.value

            #expect(await storage.session == nil)
        }
    }

    /// Run against the real storage actor, which owns the generation guard (D16, D57).
    enum LateLogIn {
        @Test static func givenLogOutWhileLogInIsInFlight_whenResponseArrives_thenNothingIsSaved() async throws {
            let service = AuthNetworkServiceMock(holds: .logIn)
            let storage = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: "harness.tests.\(UUID().uuidString)")
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            let logIn = Task { try await sut.logIn(email: .fixture("ada@example.com"), password: "secret123") }
            var started = service.heldCallStarted.makeAsyncIterator()
            await started.next()
            await sut.logOut()
            await service.release()
            _ = await logIn.result

            #expect(try await storage.load() == nil)
        }

        @Test static func givenAnotherSessionSavedWhileLogInIsInFlight_whenResponseArrives_thenNewerSessionIsKept() async throws {
            let bob = Session(token: "tok_bob", email: "bob@example.com")
            let service = AuthNetworkServiceMock(holds: .logIn)
            let storage = KeychainSessionStorage(keychain: TokenKeychainFake(), suiteName: "harness.tests.\(UUID().uuidString)")
            let sut = DefaultAuthRepository(networkService: service, storage: storage)

            let logIn = Task { try await sut.logIn(email: .fixture("ada@example.com"), password: "secret123") }
            var started = service.heldCallStarted.makeAsyncIterator()
            await started.next()
            try await storage.save(bob)
            await service.release()
            _ = await logIn.result

            #expect(try await storage.load() == bob)
        }
    }
}
