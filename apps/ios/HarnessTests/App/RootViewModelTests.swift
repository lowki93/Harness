import Testing
@testable import Harness

@MainActor
struct RootViewModelTests {
    let ada = User(email: "ada@example.com")

    @Test func givenNothingObserved_whenCreated_thenHasNoState() {
        let sut = RootViewModel(repository: UserRepositoryMock())

        #expect(sut.state == nil)
    }

    @Test func givenSignedOut_whenObserve_thenStateIsSignedOutAndNothingIsRefreshed() async {
        let repository = UserRepositoryMock()
        let sut = RootViewModel(repository: repository)

        await observe(sut, repository, emitting: [.signedOut])

        #expect(sut.state == .signedOut)
        #expect(await repository.calls == [.sessionStates])
    }

    @Test func givenSignedOutThenSaved_whenObserve_thenStateFollowsToSignedIn() async {
        let repository = UserRepositoryMock()
        let sut = RootViewModel(repository: repository)

        await observe(sut, repository, emitting: [.signedOut, .signedIn(ada)])

        #expect(sut.state == .signedIn(ada))
    }

    @Test func givenSignedInThenCleared_whenObserve_thenStateFollowsToSignedOut() async {
        let repository = UserRepositoryMock()
        let sut = RootViewModel(repository: repository)

        await observe(sut, repository, emitting: [.signedIn(ada), .signedOut])

        #expect(sut.state == .signedOut)
    }

    @Test func givenSignedIn_whenObserve_thenRefreshesTheSessionOnce() async {
        let repository = UserRepositoryMock()
        let sut = RootViewModel(repository: repository)

        await observe(sut, repository, emitting: [.signedIn(ada)])

        #expect(await repository.calls == [.sessionStates, .refreshCurrentUser])
    }

    @Test func givenSeveralStatesWhileSignedIn_whenObserve_thenRefreshesOnlyOnce() async {
        let repository = UserRepositoryMock()
        let sut = RootViewModel(repository: repository)

        await observe(sut, repository, emitting: [.signedIn(ada), .signedIn(User(email: "bob@example.com"))])

        #expect(await repository.calls.filter { $0 == .refreshCurrentUser }.count == 1)
    }

    @Test func givenRestoredSessionLoggedOutAndInAgain_whenObserve_thenRefreshesOnlyAtLaunch() async {
        let repository = UserRepositoryMock()
        let sut = RootViewModel(repository: repository)

        await observe(sut, repository, emitting: [.signedIn(ada), .signedOut, .signedIn(ada)])

        #expect(await repository.calls.filter { $0 == .refreshCurrentUser }.count == 1)
    }

    /// The API has just answered the log in or sign up (D16): no check follows it.
    @Test func givenSignedOutThenLoggedIn_whenObserve_thenNothingIsRefreshed() async {
        let repository = UserRepositoryMock()
        let sut = RootViewModel(repository: repository)

        await observe(sut, repository, emitting: [.signedOut, .signedIn(ada)])

        #expect(await repository.calls == [.sessionStates])
    }

    @Test(arguments: [AuthError.transport, .unexpected, .tooManyAttempts])
    func givenTheServerCannotAnswer_whenObserve_thenStaysSignedIn(error: AuthError) async {
        let repository = UserRepositoryMock(refreshResult: .failure(error))
        let sut = RootViewModel(repository: repository)

        await observe(sut, repository, emitting: [.signedIn(ada)])

        #expect(sut.state == .signedIn(ada))
    }

    @Test(.timeLimit(.minutes(1))) func givenKeychainReadErrorAndStoredEmail_whenObserve_thenStateIsSignedIn() async {
        let storage = SessionStorageMock(
            session: Session(token: "tok_abc123", email: "ada@example.com"),
            loadError: SessionStorageMockError.unreadable
        )
        let repository = DefaultUserRepository(networkService: UserNetworkServiceMock(), storage: storage)
        let sut = RootViewModel(repository: repository)

        let observing = Task { await sut.observe() }
        await sut.waitForState()
        observing.cancel()
        await observing.value

        #expect(sut.state == .signedIn(ada))
    }
}

private extension RootViewModelTests {
    /// Emits the states, ends the stream, then waits for the observation, which returns once its launch check is done.
    func observe(_ sut: RootViewModel, _ repository: UserRepositoryMock, emitting states: [SessionState]) async {
        for state in states { await repository.emit(state) }
        await repository.finishStates()
        await sut.observe()
    }
}

private extension RootViewModel {
    /// Bounded by the caller's `.timeLimit`.
    func waitForState() async {
        while state == nil { await Task.yield() }
    }
}
