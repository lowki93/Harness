import SwiftRoutingTestSupport
import Testing
@testable import Harness

@MainActor
struct SignUpViewModelTests {
    enum Validation {
        @MainActor @Test static func givenDifferentPasswords_whenSubmit_thenShowsMismatchAndSendsNothing() async {
            let repository = AuthRepositoryMock()
            let test = SignUpViewModelTests()
            let sut = test.makeSUT(repository, confirmation: "secret124")

            await sut.submit()

            #expect(sut.confirmationError == .passwordsDiffer)
            #expect(await repository.calls.isEmpty)
        }

        @MainActor @Test(arguments: ["", "ada", "ada@", "@example.com", "ada@example", "a da@example.com"])
        static func givenMalformedEmail_whenSubmit_thenShowsEmailErrorAndSendsNothing(email: String) async {
            let repository = AuthRepositoryMock()
            let test = SignUpViewModelTests()
            let sut = test.makeSUT(repository, email: email)

            await sut.submit()

            #expect(sut.emailError == .invalidEmail)
            #expect(await repository.calls.isEmpty)
        }

        @MainActor @Test(arguments: ["", "short12", String(repeating: "a", count: 129)])
        static func givenPasswordOutsideLengthRule_whenSubmit_thenShowsPasswordErrorAndSendsNothing(password: String) async {
            let repository = AuthRepositoryMock()
            let test = SignUpViewModelTests()
            let sut = test.makeSUT(repository, password: password, confirmation: password)

            await sut.submit()

            #expect(sut.passwordError == .invalidPassword)
            #expect(await repository.calls.isEmpty)
        }

        @MainActor @Test(arguments: ["12345678", String(repeating: "a", count: 128)])
        static func givenPasswordAtTheLimits_whenSubmit_thenSignsUp(password: String) async {
            let repository = AuthRepositoryMock()
            let test = SignUpViewModelTests()
            let sut = test.makeSUT(repository, password: password, confirmation: password)

            await sut.submit()

            #expect(sut.passwordError == nil)
            #expect(await repository.calls == [.signUp(email: .fixture("ada@example.com"), password: .fixture(password))])
        }

        @MainActor @Test static func givenMixedCaseEmail_whenSubmit_thenSignsUpWithTheLowerCasedEmail() async {
            let repository = AuthRepositoryMock()
            let test = SignUpViewModelTests()
            let sut = test.makeSUT(repository, email: "Ada@Example.com")

            await sut.submit()

            #expect(await repository.calls == [.signUp(email: .fixture("ada@example.com"), password: .fixture("secret123"))])
        }

        @MainActor @Test static func givenPasswordWithMultiCodeUnitCharacters_whenSubmit_thenCountsLikeTheAPI() async {
            let repository = AuthRepositoryMock()
            let test = SignUpViewModelTests()
            let password = String(repeating: "😀", count: 65)
            let sut = test.makeSUT(repository, password: password, confirmation: password)

            await sut.submit()

            #expect(sut.passwordError == .invalidPassword)
            #expect(await repository.calls.isEmpty)
        }

        @MainActor @Test static func givenPreviousFieldErrors_whenSubmitIsValid_thenClearsThem() async {
            let repository = AuthRepositoryMock()
            let test = SignUpViewModelTests()
            let sut = test.makeSUT(repository, email: "nope")
            await sut.submit()

            sut.email = "ada@example.com"
            await sut.submit()

            #expect(sut.emailError == nil)
        }
    }

    enum Submit {
        @MainActor @Test static func givenValidInput_whenSubmit_thenSignsUpWithTheTrimmedEmail() async {
            let repository = AuthRepositoryMock()
            let test = SignUpViewModelTests()
            let sut = test.makeSUT(repository, email: " ada@example.com ")

            await sut.submit()

            #expect(await repository.calls == [.signUp(email: .fixture("ada@example.com"), password: .fixture("secret123"))])
        }

        @MainActor @Test(arguments: [
            (AuthError.emailTaken, SignUpError.emailTaken),
            (AuthError.tooManyAttempts, SignUpError.tooManyAttempts),
            (AuthError.transport, SignUpError.unexpected),
            (AuthError.unexpected, SignUpError.unexpected),
            (AuthError.invalidInput, SignUpError.invalidInput),
            (AuthError.invalidCredentials, SignUpError.unexpected),
        ] as [(AuthError, SignUpError)])
        static func givenRepositoryFailure_whenSubmit_thenShowsTheMessageAndKeepsTheInput(error: AuthError, expected: SignUpError) async {
            let repository = AuthRepositoryMock(authResult: .failure(error))
            let test = SignUpViewModelTests()
            let sut = test.makeSUT(repository)

            await sut.submit()

            #expect(sut.message == expected)
            #expect(sut.email == "ada@example.com")
            #expect(sut.password == "secret123")
            #expect(sut.confirmation == "secret123")
            #expect(!sut.isSending)
        }
    }

    enum Navigation {
        @MainActor @Test static func whenShowLogIn_thenPopsBackToLogIn() {
            let router = RouterSpy(root: AuthRoute.logIn)
            let sut = SignUpViewModel(repository: AuthRepositoryMock(), router: router)

            sut.showLogIn()

            #expect(router.popCallCount == 1)
        }
    }

    enum Sending {
        @MainActor @Test static func givenRequestInFlight_whenInspected_thenIsSendingAndCannotSubmit() async {
            let repository = AuthRepositoryMock(holdsAuthentication: true)
            let test = SignUpViewModelTests()
            let sut = test.makeSUT(repository)

            let task = Task { await sut.submit() }
            var started = repository.heldCallStarted.makeAsyncIterator()
            await started.next()

            #expect(sut.isSending)
            #expect(!sut.canSubmit)

            await repository.release()
            await task.value
            #expect(!sut.isSending)
        }
    }
}

private extension SignUpViewModelTests {
    func makeSUT(_ repository: AuthRepositoryMock, email: String = "ada@example.com", password: String = "secret123", confirmation: String = "secret123") -> SignUpViewModel {
        let sut = SignUpViewModel(repository: repository, router: RouterSpy(root: AuthRoute.logIn))
        sut.email = email
        sut.password = password
        sut.confirmation = confirmation
        return sut
    }
}
