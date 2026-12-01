import SwiftRoutingTestSupport
import Testing
@testable import Harness

@MainActor
struct SignedInViewModelTests {
    let router = RouterSpy(root: AppRoute.signedIn(verifySession: true))

    enum Load {
        @MainActor @Test static func givenStoredUser_whenLoad_thenShowsItsEmail() async {
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(UserRepositoryMock(currentUser: User(email: "ada@example.com")))

            await sut.load()

            #expect(sut.email == "ada@example.com")
        }

        @MainActor @Test static func givenNothingLoaded_whenCreated_thenHasNoEmail() {
            let test = SignedInViewModelTests()
            let sut = test.makeSUT()

            #expect(sut.email == nil)
        }

        @MainActor @Test static func givenRefreshedUser_whenVerify_thenShowsTheRefreshedEmail() async {
            let users = UserRepositoryMock(currentUser: User(email: "ada@example.com"), refreshResult: .success(User(email: "new@example.com")))
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(users)

            await sut.load()
            await sut.verify()

            #expect(sut.email == "new@example.com")
        }
    }

    enum LogOut {
        @MainActor @Test static func whenLogOut_thenCallsTheRepositoryAndReturnsToLogIn() async {
            let repository = AuthRepositoryMock()
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(auth: repository)

            await sut.logOut()

            #expect(await repository.calls == [.logOut])
            #expect(test.updatedRoots == [.logIn])
        }

        @MainActor @Test static func givenIdle_whenCreated_thenIsNotLoggingOut() {
            let test = SignedInViewModelTests()
            let sut = test.makeSUT()

            #expect(!sut.isLoggingOut)
        }

        @MainActor @Test static func givenLogOutInFlight_thenIsLoggingOutUntilItReturns() async {
            let repository = AuthRepositoryMock(holdsLogOut: true)
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(auth: repository)

            let logOut = Task { await sut.logOut() }
            var started = repository.heldCallStarted.makeAsyncIterator()
            await started.next()
            #expect(sut.isLoggingOut)
            #expect(test.updatedRoots.isEmpty)
            await repository.release()
            await logOut.value

            #expect(test.updatedRoots == [.logIn])
        }
    }

    enum Verify {
        @MainActor @Test static func givenSessionStillValid_whenVerify_thenStaysSignedIn() async {
            let repository = UserRepositoryMock(refreshResult: .success(User(email: "ada@example.com")))
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(repository)

            await sut.verify()

            #expect(await repository.calls == [.refreshCurrentUser])
            #expect(test.updatedRoots.isEmpty)
        }

        @MainActor @Test static func givenSessionExpired_whenVerify_thenReturnsToLogInWithTheExpiredMessage() async {
            let repository = UserRepositoryMock(refreshResult: .failure(.sessionExpired))
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(repository)

            await sut.verify()

            #expect(test.updatedRoots == [.logIn])
        }

        @MainActor @Test static func givenSignedOutByTheServer_whenVerify_thenReturnsToLogInSilently() async {
            let repository = UserRepositoryMock(refreshResult: .failure(.signedOut))
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(repository)

            await sut.verify()

            #expect(test.updatedRoots == [.logIn])
        }

        @MainActor @Test(arguments: [AuthError.transport, .unexpected, .tooManyAttempts])
        static func givenTheServerCannotAnswer_whenVerify_thenStaysSignedIn(error: AuthError) async {
            let repository = UserRepositoryMock(refreshResult: .failure(error))
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(repository)

            await sut.verify()

            #expect(test.updatedRoots.isEmpty)
        }

        @MainActor @Test static func givenAlreadyVerifiedSession_whenVerify_thenDoesNotCheckAgain() async {
            let repository = UserRepositoryMock()
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(repository, verifySession: false)

            await sut.verify()

            #expect(await repository.calls.isEmpty)
        }

        @MainActor @Test static func givenVerificationInFlight_whenLogOutThenResultArrivesLate_thenDoesNotChangeTheScreenAgain() async {
            let repository = UserRepositoryMock(refreshResult: .failure(.sessionExpired), holdsRefresh: true)
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(repository)

            let verification = Task { await sut.verify() }
            var started = repository.heldCallStarted.makeAsyncIterator()
            await started.next()
            await sut.logOut()
            await repository.release()
            await verification.value

            #expect(test.updatedRoots == [.logIn])
        }

        @MainActor @Test static func givenVerificationInFlight_whenLogOut_thenCancelsTheVerification() async {
            let repository = UserRepositoryMock(holdsRefresh: true)
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(repository)

            let verification = Task { await sut.verify() }
            var started = repository.heldCallStarted.makeAsyncIterator()
            await started.next()
            await sut.logOut()
            await repository.release()
            await verification.value

            #expect(await repository.refreshWasCancelled)
        }

        @MainActor @Test static func givenVerificationInFlight_whenScreenIsLeft_thenIgnoresTheLateResult() async {
            let repository = UserRepositoryMock(refreshResult: .failure(.sessionExpired), holdsRefresh: true)
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(repository)

            let verification = Task { await sut.verify() }
            var started = repository.heldCallStarted.makeAsyncIterator()
            await started.next()
            verification.cancel()
            await repository.release()
            await verification.value

            #expect(test.updatedRoots.isEmpty)
        }
    }
}

private extension SignedInViewModelTests {
    func makeSUT(
        _ users: UserRepositoryMock = UserRepositoryMock(),
        auth: AuthRepositoryMock = AuthRepositoryMock(),
        verifySession: Bool = true
    ) -> SignedInViewModel {
        SignedInViewModel(verifiesSession: verifySession, userRepository: users, authRepository: auth, router: router)
    }

    var updatedRoots: [AppRoute?] {
        router.updatedRoots.map { $0 as? AppRoute }
    }
}
