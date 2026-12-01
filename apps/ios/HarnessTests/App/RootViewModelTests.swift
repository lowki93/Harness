import Testing
@testable import Harness

@MainActor
struct RootViewModelTests {
    @Test func givenNothingLoaded_whenCreated_thenHasNoInitialRoute() {
        let sut = RootViewModel(repository: UserRepositoryMock())

        #expect(sut.initialRoute == nil)
    }

    @Test func givenNoStoredUser_whenLoad_thenOpensOnLogInWithoutNotice() async {
        let sut = RootViewModel(repository: UserRepositoryMock(currentUser: nil))

        await sut.load()

        #expect(sut.initialRoute == .logIn)
    }

    @Test func givenStoredUser_whenLoad_thenOpensOnSignedInAndVerifiesTheSession() async {
        let repository = UserRepositoryMock(currentUser: User(email: "ada@example.com"))
        let sut = RootViewModel(repository: repository)

        await sut.load()

        #expect(sut.initialRoute == .signedIn(verifySession: true))
        #expect(await repository.calls == [.currentUser])
    }

    @Test func givenKeychainReadErrorAndStoredEmail_whenLoad_thenOpensOnSignedIn() async {
        let storage = SessionStorageMock(
            session: Session(token: "tok_abc123", email: "ada@example.com"),
            loadError: SessionStorageMockError.unreadable
        )
        let repository = DefaultUserRepository(networkService: UserNetworkServiceMock(), storage: storage)
        let sut = RootViewModel(repository: repository)

        await sut.load()

        #expect(sut.initialRoute == .signedIn(verifySession: true))
    }
}
