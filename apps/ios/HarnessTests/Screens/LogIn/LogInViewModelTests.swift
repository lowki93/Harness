import SwiftRoutingTestSupport
import Testing
@testable import Harness

@MainActor
struct LogInViewModelTests {
    let router = RouterSpy(root: AuthRoute.logIn)

    enum SignOutNotice {
        @MainActor @Test static func givenSessionExpiredReason_whenLoad_thenShowsTheExpiredMessage() async {
            let users = UserRepositoryMock(signOutReason: .sessionExpired)
            let test = LogInViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(), users: users)

            await sut.load()

            #expect(sut.error == .sessionExpired)
            #expect(await users.calls == [.consumeSignOutReason])
        }

        @MainActor @Test static func givenNoReason_whenLoad_thenShowsNoMessage() async {
            let test = LogInViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(), users: UserRepositoryMock(signOutReason: nil))

            await sut.load()

            #expect(sut.error == nil)
        }

        @MainActor @Test static func givenNothingLoaded_whenCreated_thenShowsNoMessage() {
            let test = LogInViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock())

            #expect(sut.error == nil)
        }
    }

    enum Submit {
        @MainActor @Test static func givenCredentials_whenSubmit_thenLogsInWithoutNavigating() async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            sut.email = " ada@example.com "
            sut.password = "secret123"

            await sut.submit()

            #expect(await repository.calls == [.logIn(email: .fixture("ada@example.com"), password: "secret123")])
            #expect(!test.didNavigate)
        }

        @MainActor @Test static func givenMixedCaseEmail_whenSubmit_thenLogsInWithTheLowerCasedEmail() async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            sut.email = "Ada@Example.com"
            sut.password = "secret123"

            await sut.submit()

            #expect(await repository.calls == [.logIn(email: .fixture("ada@example.com"), password: "secret123")])
        }

        @MainActor @Test static func givenPasswordBelowTheSignUpMinimum_whenSubmit_thenStillLogsIn() async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            sut.email = "ada@example.com"
            sut.password = "abc"

            await sut.submit()

            #expect(await repository.calls == [.logIn(email: .fixture("ada@example.com"), password: "abc")])
        }

        @MainActor @Test(arguments: [("", ""), ("ada@example.com", ""), ("", "secret123"), ("   ", "secret123")])
        static func givenMissingInput_whenSubmit_thenAsksForEmailAndPasswordWithoutCallingTheRepository(email: String, password: String) async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            sut.email = email
            sut.password = password

            await sut.submit()

            #expect(sut.credentialsError == .missingInput)
            #expect(sut.error == nil)
            #expect(await repository.calls.isEmpty)
            #expect(!test.didNavigate)
        }

        @MainActor @Test(arguments: ["ada", "x@y.z", "ada..b@example.com", "é@example.com"])
        static func givenMalformedEmail_whenSubmit_thenShowsIncorrectCredentialsWithoutCallingTheRepository(email: String) async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            sut.email = email
            sut.password = "secret123"

            await sut.submit()

            #expect(sut.error == .invalidCredentials)
            #expect(await repository.calls.isEmpty)
            #expect(!test.didNavigate)
        }

        @MainActor @Test static func givenVeryLongPassword_whenSubmit_thenSendsItWithoutAnyClientRule() async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            let long = String(repeating: "a", count: 300)
            sut.email = "ada@example.com"
            sut.password = long

            await sut.submit()

            #expect(await repository.calls == [.logIn(email: .fixture("ada@example.com"), password: long)])
        }

        @MainActor @Test(arguments: [
            AuthError.invalidCredentials, .tooManyAttempts, .invalidInput, .transport, .unexpected, .signedOut,
        ])
        static func givenRepositoryFailure_whenSubmit_thenShowsTheErrorAndKeepsTheInput(error: AuthError) async {
            let repository = AuthRepositoryMock(authResult: .failure(error))
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            sut.email = "ada@example.com"
            sut.password = "secret123"

            await sut.submit()

            #expect(sut.error == error)
            #expect(sut.email == "ada@example.com")
            #expect(sut.password == "secret123")
            #expect(!sut.isSending)
            #expect(!test.didNavigate)
        }

        @MainActor @Test static func givenMissingInputShown_whenSubmitWithInput_thenClearsIt() async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            await sut.submit()
            sut.email = "ada@example.com"
            sut.password = "secret123"

            await sut.submit()

            #expect(sut.credentialsError == nil)
        }

        @MainActor @Test static func givenAPreviousMessage_whenSubmitSucceeds_thenClearsIt() async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository, users: UserRepositoryMock(signOutReason: .sessionExpired))
            sut.email = "ada@example.com"
            sut.password = "secret123"
            await sut.load()

            await sut.submit()

            #expect(sut.error == nil)
        }
    }

    enum Sending {
        @MainActor @Test static func givenRequestInFlight_whenInspected_thenIsSendingAndCannotSubmit() async {
            let repository = AuthRepositoryMock(holdsAuthentication: true)
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            sut.email = "ada@example.com"
            sut.password = "secret123"

            let task = Task { await sut.submit() }
            var started = repository.heldCallStarted.makeAsyncIterator()
            await started.next()

            #expect(sut.isSending)
            #expect(!sut.canSubmit)

            await repository.release()
            await task.value
            #expect(!sut.isSending)
        }

        @MainActor @Test static func givenRequestInFlight_whenSubmitAgain_thenSendsOnlyOneRequest() async {
            let repository = AuthRepositoryMock(holdsAuthentication: true)
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            sut.email = "ada@example.com"
            sut.password = "secret123"

            let task = Task { await sut.submit() }
            var started = repository.heldCallStarted.makeAsyncIterator()
            await started.next()
            await sut.submit()
            await repository.release()
            await task.value

            #expect(await repository.calls.count == 1)
        }
    }

    enum Navigation {
        @MainActor @Test static func whenShowSignUp_thenPushesTheSignUpRoute() {
            let router = RouterSpy(root: AuthRoute.logIn)
            let sut = LogInViewModel(authRepository: AuthRepositoryMock(), userRepository: UserRepositoryMock(), router: router)

            sut.showSignUp()

            #expect(router.pushedRoutes.map { $0 as? AuthRoute } == [.signUp])
        }
    }
}

private extension LogInViewModelTests {
    func makeSUT(_ repository: AuthRepositoryMock, users: UserRepositoryMock = UserRepositoryMock()) -> LogInViewModel {
        LogInViewModel(authRepository: repository, userRepository: users, router: router)
    }

    /// Log in never navigates by itself: the session state swaps the root (D59).
    var didNavigate: Bool {
        !router.updatedRoots.isEmpty || !router.pushedRoutes.isEmpty
    }
}
