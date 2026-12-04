import SwiftRoutingTestSupport
import Testing
@testable import Harness

@MainActor
struct ChangeEmailViewModelTests {
    let router = RouterSpy(root: AppRoute.home)

    enum Validation {
        @MainActor @Test static func givenValidForm_whenInspected_thenCanSubmit() {
            let sut = ChangeEmailViewModelTests().makeSUT(UserRepositoryMock())

            #expect(sut.canSubmit)
        }

        @MainActor @Test(arguments: ["", "ada", "ada@", "@example.com", "ada@example", "a da@example.com"])
        static func givenMalformedEmail_whenSubmit_thenShowsEmailErrorAndSendsNothing(email: String) async {
            let repository = UserRepositoryMock()
            let sut = ChangeEmailViewModelTests().makeSUT(repository, email: email)

            await sut.submit()

            #expect(sut.emailError == .invalidEmail)
            #expect(!sut.canSubmit)
            #expect(await repository.calls.isEmpty)
        }

        @MainActor @Test static func givenNoPassword_whenInspected_thenCannotSubmit() {
            let sut = ChangeEmailViewModelTests().makeSUT(UserRepositoryMock(), password: "")

            #expect(!sut.canSubmit)
        }

        @MainActor @Test static func givenMalformedEmail_whenFocusLeavesIt_thenShowsTheErrorAndEditingItClearsOnceValid() {
            let sut = ChangeEmailViewModelTests().makeSUT(UserRepositoryMock(), email: "ada@")
            sut.fieldDidLoseFocus(.email)
            #expect(sut.emailError == .invalidEmail)

            sut.email = "ada@example.com"

            #expect(sut.emailError == nil)
        }

        @MainActor @Test static func givenUntouchedField_whenFocusLeavesIt_thenShowsNothing() {
            let sut = ChangeEmailViewModel(repository: UserRepositoryMock(), router: RouterSpy(root: AppRoute.home))

            sut.fieldDidLoseFocus(.email)

            #expect(sut.emailError == nil)
        }
    }

    enum Submit {
        @MainActor @Test static func givenValidForm_whenSubmit_thenRequestsTheChangeWithTheLowerCasedEmailAndPushesConfirmEmail() async {
            let repository = UserRepositoryMock()
            let test = ChangeEmailViewModelTests()
            let sut = test.makeSUT(repository, email: " New@Example.com ")

            await sut.submit()

            #expect(await repository.calls == [.requestEmailChange(newEmail: .fixture("new@example.com"), currentPassword: "old-secret")])
            #expect(test.router.pushedRoutes.map { $0 as? AppRoute } == [.confirmEmail])
        }

        @MainActor @Test(arguments: [AuthError.emailUnchanged, .emailTaken])
        static func givenEmailRejected_whenSubmit_thenShowsTheEmailFieldErrorAndStays(error: AuthError) async {
            let test = ChangeEmailViewModelTests()
            let sut = test.makeSUT(UserRepositoryMock(changeResult: .failure(error)))

            await sut.submit()

            #expect(sut.emailError == nil)
            #expect(sut.emailRequestError == error)
            #expect(sut.error == nil)
            #expect(test.router.pushedRoutes.isEmpty)
        }

        @MainActor @Test static func givenEmailRejected_whenTheEmailIsEdited_thenTheErrorGoes() async {
            let sut = ChangeEmailViewModelTests().makeSUT(UserRepositoryMock(changeResult: .failure(.emailTaken)))
            await sut.submit()

            sut.email = "other@example.com"

            #expect(sut.emailRequestError == nil)
        }

        @MainActor @Test static func givenIncorrectPassword_whenSubmit_thenShowsThePasswordFieldError() async {
            let test = ChangeEmailViewModelTests()
            let sut = test.makeSUT(UserRepositoryMock(changeResult: .failure(.incorrectPassword)))

            await sut.submit()

            #expect(sut.passwordError == .incorrectPassword)
            #expect(sut.error == nil)
            #expect(test.router.pushedRoutes.isEmpty)
        }

        @MainActor @Test static func givenIncorrectPasswordShown_whenThePasswordIsEdited_thenTheErrorGoes() async {
            let sut = ChangeEmailViewModelTests().makeSUT(UserRepositoryMock(changeResult: .failure(.incorrectPassword)))
            await sut.submit()

            sut.password = "old-secret2"

            #expect(sut.passwordError == nil)
        }

        @MainActor @Test static func givenTooManyAttempts_whenSubmit_thenShowsTheBanner() async {
            let sut = ChangeEmailViewModelTests().makeSUT(UserRepositoryMock(changeResult: .failure(.tooManyAttempts)))

            await sut.submit()

            #expect(sut.error == .tooManyAttempts)
        }

        @MainActor @Test(arguments: [AuthError.transport, .unexpected])
        static func givenTransportOrUnexpected_whenSubmit_thenShowsTheBannerAndStays(error: AuthError) async {
            let test = ChangeEmailViewModelTests()
            let sut = test.makeSUT(UserRepositoryMock(changeResult: .failure(error)))

            await sut.submit()

            #expect(sut.error == error)
            #expect(test.router.pushedRoutes.isEmpty)
        }

        @MainActor @Test(arguments: [AuthError.sessionExpired, .signedOut])
        static func givenSessionEnded_whenSubmit_thenShowsNoError(error: AuthError) async {
            let test = ChangeEmailViewModelTests()
            let sut = test.makeSUT(UserRepositoryMock(changeResult: .failure(error)))

            await sut.submit()

            #expect(sut.error == nil)
            #expect(sut.emailRequestError == nil)
            #expect(sut.passwordError == nil)
            #expect(test.router.pushedRoutes.isEmpty)
        }

        @MainActor @Test static func givenCallInFlight_whenInspected_thenIsSubmittingAndCannotSubmitAgain() async {
            let repository = UserRepositoryMock(holdsChanges: true)
            let sut = ChangeEmailViewModelTests().makeSUT(repository)

            let task = Task { await sut.submit() }
            var started = repository.heldCallStarted.makeAsyncIterator()
            await started.next()

            #expect(sut.isSubmitting)
            #expect(!sut.canSubmit)

            await repository.release()
            await task.value
            #expect(!sut.isSubmitting)
        }
    }

    enum Navigation {
        @MainActor @Test static func whenCancel_thenPopsWithoutCallingTheRepository() async {
            let repository = UserRepositoryMock()
            let test = ChangeEmailViewModelTests()
            let sut = test.makeSUT(repository)

            sut.cancel()

            #expect(test.router.popCallCount == 1)
            #expect(await repository.calls.isEmpty)
        }
    }
}

private extension ChangeEmailViewModelTests {
    func makeSUT(_ repository: UserRepositoryMock, email: String = "new@example.com", password: String = "old-secret") -> ChangeEmailViewModel {
        let sut = ChangeEmailViewModel(repository: repository, router: router)
        sut.email = email
        sut.password = password
        return sut
    }
}
