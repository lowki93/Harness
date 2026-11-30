import SwiftRouting
import SwiftRoutingTestSupport
import Testing
@testable import Harness

@MainActor
struct SignUpViewModelTests {
    let router = RouterSpy(root: AppRoute.logIn(notice: nil))

    private func makeSUT(_ repository: AuthRepositoryMock, email: String = "ada@example.com", password: String = "secret123", confirmation: String = "secret123") -> SignUpViewModel {
        let sut = SignUpViewModel(repository: repository, router: router)
        sut.email = email
        sut.password = password
        sut.confirmation = confirmation
        return sut
    }

    private var updatedRoots: [AppRoute?] {
        router.updatedRoots.map { $0 as? AppRoute }
    }

    enum Validation {
        @MainActor @Test static func givenDifferentPasswords_whenSubmit_thenShowsMismatchAndSendsNothing() async {
            let repository = AuthRepositoryMock()
            let test = SignUpViewModelTests()
            let sut = test.makeSUT(repository, confirmation: "secret124")

            await sut.submit()

            #expect(sut.confirmationError == "Passwords do not match")
            #expect(await repository.calls.isEmpty)
            #expect(test.updatedRoots.isEmpty)
        }

        @MainActor @Test(arguments: ["", "ada", "ada@", "@example.com", "ada@example", "a da@example.com"])
        static func givenMalformedEmail_whenSubmit_thenShowsEmailErrorAndSendsNothing(email: String) async {
            let repository = AuthRepositoryMock()
            let test = SignUpViewModelTests()
            let sut = test.makeSUT(repository, email: email)

            await sut.submit()

            #expect(sut.emailError == "Enter a valid email address")
            #expect(await repository.calls.isEmpty)
        }

        @MainActor @Test(arguments: ["", "short12", String(repeating: "a", count: 129)])
        static func givenPasswordOutsideLengthRule_whenSubmit_thenShowsPasswordErrorAndSendsNothing(password: String) async {
            let repository = AuthRepositoryMock()
            let test = SignUpViewModelTests()
            let sut = test.makeSUT(repository, password: password, confirmation: password)

            await sut.submit()

            #expect(sut.passwordError == "Password must be 8 to 128 characters")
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

            #expect(sut.passwordError == "Password must be 8 to 128 characters")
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
        @MainActor @Test static func givenValidInput_whenSubmit_thenSignsUpAndShowsSignedInWithTheEmail() async {
            let repository = AuthRepositoryMock(authResult: .success(User(email: "ada@example.com")))
            let test = SignUpViewModelTests()
            let sut = test.makeSUT(repository, email: " ada@example.com ")

            await sut.submit()

            #expect(await repository.calls == [.signUp(email: .fixture("ada@example.com"), password: .fixture("secret123"))])
            #expect(test.updatedRoots == [.signedIn(email: "ada@example.com", verifySession: false)])
        }

        @MainActor @Test(arguments: [
            (AuthError.emailTaken, "An account already exists with this email"),
            (AuthError.tooManyAttempts, "Too many attempts, try again later"),
            (AuthError.transport, "Something went wrong, try again later"),
            (AuthError.unexpected, "Something went wrong, try again later"),
            (AuthError.invalidInput, "Something went wrong, try again later"),
        ] as [(AuthError, String)])
        static func givenRepositoryFailure_whenSubmit_thenShowsTheMessageAndKeepsTheInput(error: AuthError, message: String) async {
            let repository = AuthRepositoryMock(authResult: .failure(error))
            let test = SignUpViewModelTests()
            let sut = test.makeSUT(repository)

            await sut.submit()

            #expect(sut.message == message)
            #expect(sut.email == "ada@example.com")
            #expect(sut.password == "secret123")
            #expect(sut.confirmation == "secret123")
            #expect(!sut.isSending)
            #expect(test.updatedRoots.isEmpty)
        }
    }

    enum Navigation {
        /// A real `Router` keeps pushed screens on `update(root:)`, so the spy cannot show a leftover Sign up.
        @MainActor @Test static func givenSignUpPushedOnLogIn_whenSignUpSucceeds_thenStackIsEmptyAndRootIsSignedIn() async {
            let router = Router(configuration: .default)
            router.update(root: AppRoute.logIn(notice: nil))
            router.push(AppRoute.signUp)
            let sut = SignUpViewModel(repository: AuthRepositoryMock(), router: router)
            sut.email = "ada@example.com"
            sut.password = "secret123"
            sut.confirmation = "secret123"

            await sut.submit()

            #expect(router.pathCount == 0)
            #expect(router.root.wrapped as? AppRoute == .signedIn(email: "ada@example.com", verifySession: false))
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
