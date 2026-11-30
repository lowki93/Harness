import SwiftRoutingTestSupport
import Testing
@testable import Harness

@MainActor
struct SignedInViewModelTests {
    let router = RouterSpy(root: AppRoute.signedIn(email: "ada@example.com", verifySession: true))

    private func makeSUT(_ repository: AuthRepositoryMock, verifySession: Bool = true) -> SignedInViewModel {
        SignedInViewModel(email: "ada@example.com", verifiesSession: verifySession, repository: repository, router: router)
    }

    private var updatedRoots: [AppRoute?] {
        router.updatedRoots.map { $0 as? AppRoute }
    }

    enum LogOut {
        @MainActor @Test static func whenLogOut_thenCallsTheRepositoryAndReturnsToLogIn() async {
            let repository = AuthRepositoryMock()
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(repository)

            await sut.logOut()

            #expect(await repository.calls == [.logOut])
            #expect(test.updatedRoots == [.logIn(notice: nil)])
        }

        @MainActor @Test static func givenIdle_whenCreated_thenIsNotLoggingOut() {
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock())

            #expect(!sut.isLoggingOut)
        }

        @MainActor @Test static func givenLogOutInFlight_thenIsLoggingOutUntilItReturns() async {
            let repository = AuthRepositoryMock(holdsLogOut: true)
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(repository)

            let logOut = Task { await sut.logOut() }
            var started = repository.heldCallStarted.makeAsyncIterator()
            await started.next()
            #expect(sut.isLoggingOut)
            #expect(test.updatedRoots.isEmpty)
            await repository.release()
            await logOut.value

            #expect(test.updatedRoots == [.logIn(notice: nil)])
        }
    }

    enum Verify {
        @MainActor @Test static func givenSessionStillValid_whenVerify_thenStaysSignedIn() async {
            let repository = AuthRepositoryMock(verifyResult: .success(User(email: "ada@example.com")))
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(repository)

            await sut.verify()

            #expect(await repository.calls == [.verifySession])
            #expect(test.updatedRoots.isEmpty)
        }

        @MainActor @Test static func givenSessionExpired_whenVerify_thenReturnsToLogInWithTheExpiredMessage() async {
            let repository = AuthRepositoryMock(verifyResult: .failure(.sessionExpired))
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(repository)

            await sut.verify()

            #expect(test.updatedRoots == [.logIn(notice: "Your session has expired, please log in again")])
        }

        @MainActor @Test static func givenSignedOutByTheServer_whenVerify_thenReturnsToLogInSilently() async {
            let repository = AuthRepositoryMock(verifyResult: .failure(.signedOut))
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(repository)

            await sut.verify()

            #expect(test.updatedRoots == [.logIn(notice: nil)])
        }

        @MainActor @Test(arguments: [AuthError.transport, .unexpected, .tooManyAttempts])
        static func givenTheServerCannotAnswer_whenVerify_thenStaysSignedIn(error: AuthError) async {
            let repository = AuthRepositoryMock(verifyResult: .failure(error))
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(repository)

            await sut.verify()

            #expect(test.updatedRoots.isEmpty)
        }

        @MainActor @Test static func givenAlreadyVerifiedSession_whenVerify_thenDoesNotCheckAgain() async {
            let repository = AuthRepositoryMock()
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(repository, verifySession: false)

            await sut.verify()

            #expect(await repository.calls.isEmpty)
        }

        @MainActor @Test static func givenVerificationInFlight_whenLogOutThenResultArrivesLate_thenDoesNotChangeTheScreenAgain() async {
            let repository = AuthRepositoryMock(verifyResult: .failure(.sessionExpired), holdsVerification: true)
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(repository)

            let verification = Task { await sut.verify() }
            var started = repository.heldCallStarted.makeAsyncIterator()
            await started.next()
            await sut.logOut()
            await repository.release()
            await verification.value

            #expect(test.updatedRoots == [.logIn(notice: nil)])
        }

        @MainActor @Test static func givenVerificationInFlight_whenLogOut_thenCancelsTheVerification() async {
            let repository = AuthRepositoryMock(holdsVerification: true)
            let test = SignedInViewModelTests()
            let sut = test.makeSUT(repository)

            let verification = Task { await sut.verify() }
            var started = repository.heldCallStarted.makeAsyncIterator()
            await started.next()
            await sut.logOut()
            await repository.release()
            await verification.value

            #expect(await repository.verificationWasCancelled)
        }

        @MainActor @Test static func givenVerificationInFlight_whenScreenIsLeft_thenIgnoresTheLateResult() async {
            let repository = AuthRepositoryMock(verifyResult: .failure(.sessionExpired), holdsVerification: true)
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
