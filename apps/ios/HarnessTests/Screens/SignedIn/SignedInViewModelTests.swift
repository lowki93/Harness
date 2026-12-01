import Testing
@testable import Harness

@MainActor
struct SignedInViewModelTests {
    enum Load {
        @MainActor @Test static func givenStoredUser_whenLoad_thenShowsItsEmail() async {
            let sut = makeSUT(UserRepositoryMock(currentUser: User(email: "ada@example.com")))

            await sut.load()

            #expect(sut.email == "ada@example.com")
        }

        @MainActor @Test static func givenNothingLoaded_whenCreated_thenHasNoEmail() {
            let sut = makeSUT()

            #expect(sut.email == nil)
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

@MainActor private func makeSUT(_ users: UserRepositoryMock = UserRepositoryMock(), auth: AuthRepositoryMock = AuthRepositoryMock()) -> SignedInViewModel {
    SignedInViewModel(userRepository: users, authRepository: auth)
}
