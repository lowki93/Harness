import Testing
@testable import Harness

@MainActor
struct SignedInViewModelTests {
    enum Email {
        /// The user comes from the signed-in state, so the email shows on the first frame (no storage read).
        @MainActor @Test static func givenSignedInUser_whenCreated_thenShowsItsEmail() {
            let sut = makeSUT(user: User(email: "ada@example.com"))

            #expect(sut.email == "ada@example.com")
        }
    }

    enum LogOut {
        /// The state change swaps the root (D59): the view model only ends the session.
        @MainActor @Test static func whenLogOut_thenOnlyCallsTheRepository() async {
            let repository = AuthRepositoryMock()
            let sut = makeSUT(auth: repository)

            await sut.logOut()

            #expect(await repository.calls == [.logOut])
        }

        @MainActor @Test static func givenIdle_whenCreated_thenIsNotLoggingOut() {
            let sut = makeSUT()

            #expect(!sut.isLoggingOut)
        }

        @MainActor @Test static func givenLogOutInFlight_thenIsLoggingOutUntilItReturns() async {
            let repository = AuthRepositoryMock(holdsLogOut: true)
            let sut = makeSUT(auth: repository)

            let logOut = Task { await sut.logOut() }
            var started = repository.heldCallStarted.makeAsyncIterator()
            await started.next()
            #expect(sut.isLoggingOut)
            await repository.release()
            await logOut.value

            #expect(await repository.calls == [.logOut])
        }
    }
}

@MainActor private func makeSUT(user: User = User(email: "ada@example.com"), auth: AuthRepositoryMock = AuthRepositoryMock()) -> SignedInViewModel {
    SignedInViewModel(user: user, authRepository: auth)
}
