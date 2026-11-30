import SwiftRoutingTestSupport
import Testing
@testable import Harness

@MainActor
struct LogInViewModelTests {
    let router = RouterSpy(root: AppRoute.logIn(notice: nil))

    private func makeSUT(_ repository: AuthRepositoryMock, notice: String? = nil) -> LogInViewModel {
        LogInViewModel(repository: repository, router: router, notice: notice)
    }

    private var updatedRoots: [AppRoute?] {
        router.updatedRoots.map { $0 as? AppRoute }
    }

    enum Notice {
        @MainActor @Test static func givenExpiredNotice_whenCreated_thenShowsItAsTheMessage() {
            let router = RouterSpy(root: AppRoute.logIn(notice: nil))
            let sut = LogInViewModel(repository: AuthRepositoryMock(), router: router, notice: "Your session has expired, please log in again")

            #expect(sut.message == "Your session has expired, please log in again")
        }

        @MainActor @Test static func givenNoNotice_whenCreated_thenShowsNoMessage() {
            let router = RouterSpy(root: AppRoute.logIn(notice: nil))
            let sut = LogInViewModel(repository: AuthRepositoryMock(), router: router, notice: nil)

            #expect(sut.message == nil)
        }
    }

    enum Submit {
        @MainActor @Test static func givenCredentials_whenSubmit_thenLogsInAndShowsSignedInWithTheEmail() async {
            let repository = AuthRepositoryMock(authResult: .success(User(email: "ada@example.com")))
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            sut.email = " ada@example.com "
            sut.password = "secret123"

            await sut.submit()

            #expect(await repository.calls == [.logIn(email: .fixture("ada@example.com"), password: "secret123")])
            #expect(test.updatedRoots == [.signedIn(email: "ada@example.com", verifySession: false)])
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

            #expect(sut.message == "Enter your email and password")
            #expect(await repository.calls.isEmpty)
            #expect(test.updatedRoots.isEmpty)
        }

        @MainActor @Test(arguments: ["ada", "x@y.z", "ada..b@example.com", "é@example.com"])
        static func givenMalformedEmail_whenSubmit_thenShowsIncorrectCredentialsWithoutCallingTheRepository(email: String) async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            sut.email = email
            sut.password = "secret123"

            await sut.submit()

            #expect(sut.message == "Incorrect email or password")
            #expect(await repository.calls.isEmpty)
            #expect(test.updatedRoots.isEmpty)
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
            (AuthError.invalidCredentials, "Incorrect email or password"),
            (AuthError.tooManyAttempts, "Too many attempts, try again later"),
            (AuthError.invalidInput, "Enter your email and password"),
            (AuthError.transport, "Something went wrong, try again later"),
            (AuthError.unexpected, "Something went wrong, try again later"),
        ] as [(AuthError, String)])
        static func givenRepositoryFailure_whenSubmit_thenShowsTheMessageAndKeepsTheInput(error: AuthError, message: String) async {
            let repository = AuthRepositoryMock(authResult: .failure(error))
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            sut.email = "ada@example.com"
            sut.password = "secret123"

            await sut.submit()

            #expect(sut.message == message)
            #expect(sut.email == "ada@example.com")
            #expect(sut.password == "secret123")
            #expect(!sut.isSending)
            #expect(test.updatedRoots.isEmpty)
        }

        @MainActor @Test static func givenAPreviousMessage_whenSubmitSucceeds_thenClearsIt() async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository, notice: "Your session has expired, please log in again")
            sut.email = "ada@example.com"
            sut.password = "secret123"

            await sut.submit()

            #expect(sut.message == nil)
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
            let router = RouterSpy(root: AppRoute.logIn(notice: nil))
            let sut = LogInViewModel(repository: AuthRepositoryMock(), router: router, notice: nil)

            sut.showSignUp()

            #expect(router.pushedRoutes.map { $0 as? AppRoute } == [.signUp])
        }
    }
}
