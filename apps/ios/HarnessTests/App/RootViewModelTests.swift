import Testing
@testable import Harness

@MainActor
struct RootViewModelTests {
    @Test func givenNothingLoaded_whenCreated_thenHasNoInitialRoute() {
        let sut = RootViewModel(repository: AuthRepositoryMock())

        #expect(sut.initialRoute == nil)
    }

    @Test func givenNoStoredUser_whenLoad_thenOpensOnLogInWithoutNotice() async {
        let sut = RootViewModel(repository: AuthRepositoryMock(storedUser: nil))

        await sut.load()

        #expect(sut.initialRoute == .logIn(notice: nil))
    }

    @Test func givenStoredUser_whenLoad_thenOpensOnSignedInAndVerifiesTheSession() async {
        let repository = AuthRepositoryMock(storedUser: User(email: "ada@example.com"))
        let sut = RootViewModel(repository: repository)

        await sut.load()

        #expect(sut.initialRoute == .signedIn(email: "ada@example.com", verifySession: true))
        #expect(await repository.calls == [.storedUser])
    }

    @Test func givenKeychainReadErrorAndStoredEmail_whenLoad_thenOpensOnSignedIn() async {
        let storage = SessionStorageMock(
            session: Session(token: "tok_abc123", email: "ada@example.com"),
            loadError: SessionStorageMockError.unreadable
        )
        let repository = DefaultAuthRepository(networkService: AuthNetworkServiceMock(), userService: UserNetworkServiceMock(), storage: storage)
        let sut = RootViewModel(repository: repository)

        await sut.load()

        #expect(sut.initialRoute == .signedIn(email: "ada@example.com", verifySession: true))
    }
}
