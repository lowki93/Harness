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

    enum Validity {
        @MainActor @Test(arguments: [
            ("ada@example.com", "secret123", "secret123", true),
            ("ada", "secret123", "secret123", false),
            ("ada@example.com", "short12", "short12", false),
            ("ada@example.com", String(repeating: "a", count: 129), String(repeating: "a", count: 129), false),
            ("ada@example.com", "secret123", "secret124", false),
            ("ada@example.com", "secret123", "", false),
        ])
        static func givenValues_whenInspected_thenCanSubmitOnlyWhenAllRulesPass(
            email: String, password: String, confirmation: String, expected: Bool
        ) {
            let sut = SignUpViewModelTests().makeSUT(AuthRepositoryMock(), email: email, password: password, confirmation: confirmation)

            #expect(sut.canSubmit == expected)
            #expect(sut.emailError == nil)
            #expect(sut.passwordError == nil)
            #expect(sut.confirmationError == nil)
        }
    }

    enum FocusChange {
        @MainActor @Test static func givenEditedInvalidFields_whenTheyLoseFocus_thenShowsEachError() {
            let sut = SignUpViewModelTests().makeSUT(AuthRepositoryMock(), email: "nope", password: "short", confirmation: "other")

            sut.fieldDidLoseFocus(.email)
            sut.fieldDidLoseFocus(.password)
            sut.fieldDidLoseFocus(.confirmation)

            #expect(sut.emailError == .invalidEmail)
            #expect(sut.passwordError == .invalidPassword)
            #expect(sut.confirmationError == .passwordsDiffer)
        }

        @MainActor @Test static func givenUntouchedInvalidFields_whenTheyLoseFocus_thenShowsNoError() {
            let sut = SignUpViewModel(repository: AuthRepositoryMock(), router: RouterSpy(root: AuthRoute.logIn))

            sut.fieldDidLoseFocus(.email)
            sut.fieldDidLoseFocus(.password)
            sut.fieldDidLoseFocus(.confirmation)

            #expect(sut.emailError == nil)
            #expect(sut.passwordError == nil)
            #expect(sut.confirmationError == nil)
        }

        @MainActor @Test static func givenOnlyEmailEdited_whenEmailLosesFocus_thenOtherFieldsShowNoError() {
            let sut = SignUpViewModel(repository: AuthRepositoryMock(), router: RouterSpy(root: AuthRoute.logIn))
            sut.email = "nope"

            sut.fieldDidLoseFocus(.email)

            #expect(sut.emailError == .invalidEmail)
            #expect(sut.passwordError == nil)
            #expect(sut.confirmationError == nil)
        }

        @MainActor @Test static func givenShownError_whenValueBecomesValid_thenClearsItAtOnce() {
            let sut = SignUpViewModelTests().makeSUT(AuthRepositoryMock(), email: "nope")
            sut.fieldDidLoseFocus(.email)

            sut.email = "ada@example.com"

            #expect(sut.emailError == nil)
        }

        @MainActor @Test static func givenNoShownError_whenValueBecomesInvalid_thenDoesNotShowOneWhileTyping() {
            let sut = SignUpViewModelTests().makeSUT(AuthRepositoryMock())

            sut.email = "nope"
            sut.password = "short"
            sut.confirmation = "other"

            #expect(sut.emailError == nil)
            #expect(sut.passwordError == nil)
            #expect(sut.confirmationError == nil)
        }

        @MainActor @Test static func givenEditedConfirmation_whenPasswordLosesFocus_thenRefreshesTheMismatchError() {
            let sut = SignUpViewModelTests().makeSUT(AuthRepositoryMock())

            sut.password = "secret999"
            sut.fieldDidLoseFocus(.password)
            #expect(sut.confirmationError == .passwordsDiffer)

            sut.password = "secret123"
            sut.fieldDidLoseFocus(.password)
            #expect(sut.confirmationError == nil)
        }

        @MainActor @Test static func givenUntouchedConfirmation_whenPasswordLosesFocus_thenConfirmationShowsNoError() {
            let sut = SignUpViewModel(repository: AuthRepositoryMock(), router: RouterSpy(root: AuthRoute.logIn))
            sut.password = "secret123"

            sut.fieldDidLoseFocus(.password)

            #expect(sut.confirmationError == nil)
        }
    }

    enum SubmitInvalid {
        @MainActor @Test static func givenInvalidForm_whenSubmit_thenShowsEveryInvalidFieldAndSendsNothing() async {
            let repository = AuthRepositoryMock()
            let sut = SignUpViewModel(repository: repository, router: RouterSpy(root: AuthRoute.logIn))

            await sut.submit()

            #expect(sut.emailError == .invalidEmail)
            #expect(sut.passwordError == .invalidPassword)
            #expect(sut.confirmationError == nil)
            #expect(await repository.calls.isEmpty)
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
            AuthError.emailTaken, .tooManyAttempts, .transport, .unexpected, .invalidInput,
        ])
        static func givenRepositoryFailure_whenSubmit_thenShowsTheErrorAndKeepsTheInput(error: AuthError) async {
            let repository = AuthRepositoryMock(authResult: .failure(error))
            let test = SignUpViewModelTests()
            let sut = test.makeSUT(repository)

            await sut.submit()

            #expect(sut.error == error)
            #expect(sut.email == "ada@example.com")
            #expect(sut.password == "secret123")
            #expect(sut.confirmation == "secret123")
            #expect(!sut.isSending)
        }
    }

    enum Verification {
        @MainActor @Test static func givenCodeSent_whenSubmit_thenPushesTheCheckEmailRoute() async {
            let router = RouterSpy(root: AuthRoute.logIn)
            let repository = AuthRepositoryMock(authResult: .success(.verificationRequired(email: "ada@example.com")))
            let sut = SignUpViewModel(repository: repository, router: router)
            sut.email = "ada@example.com"
            sut.password = "secret123"
            sut.confirmation = "secret123"

            await sut.submit()

            #expect(router.pushedRoutes.map { $0 as? AuthRoute } == [.checkEmail])
            #expect(sut.error == nil)
        }

        @MainActor @Test static func givenEmailTaken_whenSubmit_thenShowsTheErrorAndDoesNotNavigate() async {
            let router = RouterSpy(root: AuthRoute.logIn)
            let repository = AuthRepositoryMock(authResult: .failure(.emailTaken))
            let sut = SignUpViewModel(repository: repository, router: router)
            sut.email = "ada@example.com"
            sut.password = "secret123"
            sut.confirmation = "secret123"

            await sut.submit()

            #expect(sut.error == .emailTaken)
            #expect(router.pushedRoutes.isEmpty)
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
