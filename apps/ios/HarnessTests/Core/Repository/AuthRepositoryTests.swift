import Foundation
import Testing
@testable import Harness

struct AuthRepositoryTests {
    private static let stored = Session(token: "tok_abc123", email: "ada@example.com")

    enum SignUp {
        @Test static func givenSuccess_whenSignUp_thenStoresSessionAndReturnsUser() async throws {
            let service = AuthNetworkServiceMock()
            let storage = SessionStorageMock()
            let sut = DefaultAuthRepository(networkService: service, userService: UserNetworkServiceMock(), storage: storage)

            let user = try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))

            #expect(user == User(email: "ada@example.com"))
            #expect(await storage.session == AuthRepositoryTests.stored)
            #expect(await service.calls == [.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))])
        }

        @Test static func givenServiceFailure_whenSignUp_thenRethrowsAndStoresNothing() async {
            let service = AuthNetworkServiceMock(sessionResult: .failure(.emailTaken))
            let storage = SessionStorageMock()
            let sut = DefaultAuthRepository(networkService: service, userService: UserNetworkServiceMock(), storage: storage)

            await #expect(throws: AuthError.emailTaken) {
                _ = try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))
            }
            #expect(await storage.session == nil)
        }

        @Test static func givenStorageFailure_whenSignUp_thenThrowsUnexpected() async {
            let storage = SessionStorageMock(saveError: URLError(.cannotWriteToFile))
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), userService: UserNetworkServiceMock(), storage: storage)

            await #expect(throws: AuthError.unexpected) {
                _ = try await sut.signUp(email: .fixture("a@b.co"), password: .fixture("secret123"))
            }
        }
    }

    enum LogIn {
        @Test static func givenSuccess_whenLogIn_thenStoresSessionAndReturnsUser() async throws {
            let service = AuthNetworkServiceMock()
            let storage = SessionStorageMock()
            let sut = DefaultAuthRepository(networkService: service, userService: UserNetworkServiceMock(), storage: storage)

            let user = try await sut.logIn(email: .fixture("a@b.co"), password: "secret123")

            #expect(user == User(email: "ada@example.com"))
            #expect(await storage.session == AuthRepositoryTests.stored)
            #expect(await service.calls == [.logIn(email: .fixture("a@b.co"), password: "secret123")])
        }

        @Test static func givenWrongCredentials_whenLogIn_thenThrowsInvalidCredentials() async {
            let service = AuthNetworkServiceMock(sessionResult: .failure(.invalidCredentials))
            let sut = DefaultAuthRepository(networkService: service, userService: UserNetworkServiceMock(), storage: SessionStorageMock())

            await #expect(throws: AuthError.invalidCredentials) {
                _ = try await sut.logIn(email: .fixture("a@b.co"), password: "bad")
            }
        }

        @Test static func givenThrottled_whenLogIn_thenThrowsTooManyAttempts() async {
            let service = AuthNetworkServiceMock(sessionResult: .failure(.tooManyAttempts))
            let sut = DefaultAuthRepository(networkService: service, userService: UserNetworkServiceMock(), storage: SessionStorageMock())

            await #expect(throws: AuthError.tooManyAttempts) {
                _ = try await sut.logIn(email: .fixture("a@b.co"), password: "bad")
            }
        }
    }

    enum LogOut {
        @Test static func givenStoredSession_whenLogOut_thenCallsAPIAndClears() async {
            let service = AuthNetworkServiceMock()
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored)
            let sut = DefaultAuthRepository(networkService: service, userService: UserNetworkServiceMock(), storage: storage)

            await sut.logOut()

            #expect(await service.calls == [.logOut])
            #expect(await storage.session == nil)
        }

        @Test static func givenAPIFailure_whenLogOut_thenStillClears() async {
            let service = AuthNetworkServiceMock(logOutResult: .failure(.transport))
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored)
            let sut = DefaultAuthRepository(networkService: service, userService: UserNetworkServiceMock(), storage: storage)

            await sut.logOut()

            #expect(await storage.session == nil)
        }

        @Test static func givenHTTPError_whenLogOut_thenStillClears() async {
            let service = AuthNetworkServiceMock(logOutResult: .failure(.signedOut))
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored)
            let sut = DefaultAuthRepository(networkService: service, userService: UserNetworkServiceMock(), storage: storage)

            await sut.logOut()

            #expect(await service.calls == [.logOut])
            #expect(await storage.session == nil)
        }

        @Test static func givenNoSession_whenLogOut_thenNoCallAndStillClears() async {
            let service = AuthNetworkServiceMock()
            let storage = SessionStorageMock()
            let sut = DefaultAuthRepository(networkService: service, userService: UserNetworkServiceMock(), storage: storage)

            await sut.logOut()

            #expect(await service.calls.isEmpty)
            #expect(await storage.clearCount == 1)
        }
    }

    enum LogOutOrder {
        @Test static func givenStoredSession_whenLogOutCallIsInFlight_thenLocalSessionIsStillStored() async {
            let service = AuthNetworkServiceMock(holds: .logOut)
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored)
            let sut = DefaultAuthRepository(networkService: service, userService: UserNetworkServiceMock(), storage: storage)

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

    enum StorageReadError {
        @Test static func givenStorageReadErrorAndStoredEmail_whenStoredUser_thenReturnsUserAndKeepsSession() async {
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored, loadError: SessionStorageMockError.unreadable)
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), userService: UserNetworkServiceMock(), storage: storage)

            #expect(await sut.storedUser() == User(email: "ada@example.com"))
            #expect(await storage.clearCount == 0)
        }

        @Test static func givenStorageReadErrorAndNoStoredEmail_whenStoredUser_thenNil() async {
            let storage = SessionStorageMock(loadError: SessionStorageMockError.unreadable)
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), userService: UserNetworkServiceMock(), storage: storage)

            #expect(await sut.storedUser() == nil)
            #expect(await storage.clearCount == 0)
        }

        @Test static func givenStorageReadError_whenVerify_thenThrowsTransportAndKeepsSession() async {
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored, loadError: SessionStorageMockError.unreadable)
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), userService: UserNetworkServiceMock(), storage: storage)

            await #expect(throws: AuthError.transport) { _ = try await sut.verifySession() }
            #expect(await storage.clearCount == 0)
        }

        @Test static func givenStorageReadError_whenLogOut_thenStillClears() async {
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored, loadError: SessionStorageMockError.unreadable)
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), userService: UserNetworkServiceMock(), storage: storage)

            await sut.logOut()

            #expect(await storage.session == nil)
        }
    }

    enum Session_ {
        @Test static func givenStoredSession_whenStoredUser_thenReturnsEmail() async {
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored)
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), userService: UserNetworkServiceMock(), storage: storage)

            #expect(await sut.storedUser() == User(email: "ada@example.com"))
        }

        @Test static func givenNoSession_whenStoredUser_thenNil() async {
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), userService: UserNetworkServiceMock(), storage: SessionStorageMock())

            #expect(await sut.storedUser() == nil)
        }
    }

    enum VerifySession {
        @Test static func givenValidSession_whenVerify_thenReturnsUserAndKeepsSession() async throws {
            let service = UserNetworkServiceMock()
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored)
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), userService: service, storage: storage)

            let user = try await sut.verifySession()

            #expect(user == User(email: "ada@example.com"))
            #expect(await service.calls == [.me])
            #expect(await storage.session == AuthRepositoryTests.stored)
        }

        @Test static func givenSessionExpired_whenVerify_thenThrowsExpiredAndClears() async {
            let service = UserNetworkServiceMock(meResult: .failure(.sessionExpired))
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored)
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), userService: service, storage: storage)

            await #expect(throws: AuthError.sessionExpired) { _ = try await sut.verifySession() }
            #expect(await storage.session == nil)
        }

        @Test static func givenOtherUnauthorized_whenVerify_thenThrowsSignedOutAndClears() async {
            let service = UserNetworkServiceMock(meResult: .failure(.signedOut))
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored)
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), userService: service, storage: storage)

            await #expect(throws: AuthError.signedOut) { _ = try await sut.verifySession() }
            #expect(await storage.session == nil)
        }

        @Test static func givenTransportError_whenVerify_thenThrowsTransportAndKeepsSession() async {
            let service = UserNetworkServiceMock(meResult: .failure(.transport))
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored)
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), userService: service, storage: storage)

            await #expect(throws: AuthError.transport) { _ = try await sut.verifySession() }
            #expect(await storage.session == AuthRepositoryTests.stored)
        }

        @Test static func givenStorageReadError_whenVerify_thenThrowsTransportAndKeepsSession() async {
            let service = UserNetworkServiceMock()
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored, loadError: SessionStorageMockError.unreadable)
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), userService: service, storage: storage)

            await #expect(throws: AuthError.transport) { _ = try await sut.verifySession() }
            #expect(await storage.clearCount == 0)
            #expect(await storage.session == AuthRepositoryTests.stored)
            #expect(await service.calls.isEmpty)
        }

        @Test static func givenNoSession_whenVerify_thenThrowsSignedOutWithoutCall() async {
            let service = UserNetworkServiceMock()
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), userService: service, storage: SessionStorageMock())

            await #expect(throws: AuthError.signedOut) { _ = try await sut.verifySession() }
            #expect(await service.calls.isEmpty)
        }
    }

    enum LateVerification {
        @Test static func givenLogOutAndLogInDuringVerification_whenLateUnauthorizedArrives_thenNewerSessionIsKept() async throws {
            let bob = Session(token: "tok_bob", email: "bob@example.com")
            let service = UserNetworkServiceMock(meResult: .failure(.sessionExpired), holds: true)
            let auth = AuthNetworkServiceMock(sessionResult: .success(bob))
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored)
            let sut = DefaultAuthRepository(networkService: auth, userService: service, storage: storage)

            let verification = Task { try await sut.verifySession() }
            var started = service.heldCallStarted.makeAsyncIterator()
            await started.next()
            await sut.logOut()
            _ = try await sut.logIn(email: .fixture("bob@example.com"), password: "secret123")
            await service.release()
            _ = await verification.result

            #expect(await storage.session == bob)
        }

        @Test static func givenLogOutAndLogInDuringStorageLoad_whenLateUnauthorizedArrives_thenNewerSessionIsKept() async throws {
            let bob = Session(token: "tok_bob", email: "bob@example.com")
            let service = UserNetworkServiceMock(meResult: .failure(.sessionExpired))
            let auth = AuthNetworkServiceMock(sessionResult: .success(bob))
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored, holdsFirstLoad: true)
            let sut = DefaultAuthRepository(networkService: auth, userService: service, storage: storage)

            let verification = Task { try await sut.verifySession() }
            var started = storage.heldLoadStarted.makeAsyncIterator()
            await started.next()
            await sut.logOut()
            _ = try await sut.logIn(email: .fixture("bob@example.com"), password: "secret123")
            await storage.release()
            _ = await verification.result

            #expect(await storage.session == bob)
        }

        @Test static func givenNoNewSession_whenLateUnauthorizedArrives_thenStoredSessionIsStillCleared() async {
            let service = UserNetworkServiceMock(meResult: .failure(.sessionExpired), holds: true)
            let storage = SessionStorageMock(session: AuthRepositoryTests.stored)
            let sut = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), userService: service, storage: storage)

            let verification = Task { try await sut.verifySession() }
            var started = service.heldCallStarted.makeAsyncIterator()
            await started.next()
            await service.release()
            _ = await verification.result

            #expect(await storage.session == nil)
        }
    }
}
