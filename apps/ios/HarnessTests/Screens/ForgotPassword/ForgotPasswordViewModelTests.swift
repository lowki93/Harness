import SwiftRoutingTestSupport
import Testing
@testable import Harness

@MainActor
struct ForgotPasswordViewModelTests {
    let router = RouterSpy(root: AuthRoute.logIn)

    enum Load {
        @MainActor @Test static func givenEmailHandedOverByLogIn_whenLoad_thenPrefillsIt() async {
            let sut = ForgotPasswordViewModelTests().makeSUT(AuthRepositoryMock(resetEmailPrefill: "ada@example.com"))

            await sut.load()

            #expect(sut.email == "ada@example.com")
        }

        @MainActor @Test static func givenNothingHandedOver_whenLoad_thenEmailIsEmpty() async {
            let sut = ForgotPasswordViewModelTests().makeSUT(AuthRepositoryMock(resetEmailPrefill: nil))

            await sut.load()

            #expect(sut.email.isEmpty)
        }
    }

    enum Gating {
        @MainActor @Test(arguments: ["", "   ", "ada", "ada@", "ada@example"])
        static func givenInvalidEmail_whenInspected_thenCannotSubmit(email: String) {
            let sut = ForgotPasswordViewModelTests().makeSUT(AuthRepositoryMock())

            sut.email = email

            #expect(!sut.canSubmit)
        }

        @MainActor @Test static func givenValidEmail_whenInspected_thenCanSubmitAndSendsNothing() async {
            let repository = AuthRepositoryMock()
            let sut = ForgotPasswordViewModelTests().makeSUT(repository)

            sut.email = " Ada@Example.com "

            #expect(sut.canSubmit)
            #expect(await repository.calls.isEmpty)
        }

        @MainActor @Test static func givenInvalidEmail_whenSubmit_thenSendsNothing() async {
            let test = ForgotPasswordViewModelTests()
            let repository = AuthRepositoryMock()
            let sut = test.makeSUT(repository)
            sut.email = "ada"

            await sut.submit()

            #expect(await repository.calls.isEmpty)
            #expect(test.router.pushedRoutes.isEmpty)
        }
    }

    enum FieldError {
        @MainActor @Test static func givenEditedInvalidEmail_whenFocusLost_thenShowsInvalidEmail() {
            let sut = ForgotPasswordViewModelTests().makeSUT(AuthRepositoryMock())
            sut.email = "ada"

            sut.fieldDidLoseFocus()

            #expect(sut.emailError == .invalidEmail)
        }

        @MainActor @Test static func givenUntouchedEmail_whenFocusLost_thenShowsNoError() {
            let sut = ForgotPasswordViewModelTests().makeSUT(AuthRepositoryMock())

            sut.fieldDidLoseFocus()

            #expect(sut.emailError == nil)
        }

        @MainActor @Test static func givenShownError_whenEmailBecomesValid_thenTheErrorGoes() {
            let sut = ForgotPasswordViewModelTests().makeSUT(AuthRepositoryMock())
            sut.email = "ada"
            sut.fieldDidLoseFocus()

            sut.email = "ada@example.com"

            #expect(sut.emailError == nil)
        }
    }

    enum Submit {
        @MainActor @Test static func givenValidEmail_whenSubmit_thenRequestsTheResetAndPushesResetPassword() async {
            let test = ForgotPasswordViewModelTests()
            let repository = AuthRepositoryMock()
            let sut = test.makeSUT(repository)
            sut.email = " Ada@Example.com "

            await sut.submit()

            #expect(await repository.calls == [.requestPasswordReset(email: .fixture("ada@example.com"))])
            #expect(test.router.pushedRoutes.map { $0 as? AuthRoute } == [.resetPassword])
            #expect(sut.error == nil)
            #expect(!sut.isSending)
        }

        @MainActor @Test(arguments: [AuthError.tooManyAttempts, .transport, .unexpected])
        static func givenFailure_whenSubmit_thenShowsTheErrorAndStays(error: AuthError) async {
            let test = ForgotPasswordViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(requestResetResult: .failure(error)))
            sut.email = "ada@example.com"

            await sut.submit()

            #expect(sut.error == error)
            #expect(test.router.pushedRoutes.isEmpty)
            #expect(!sut.isSending)
        }
    }

    enum BackToLogIn {
        @MainActor @Test static func givenScreen_whenShowLogIn_thenDropsThePendingResetAndPopsToLogIn() async {
            let test = ForgotPasswordViewModelTests()
            let repository = AuthRepositoryMock()
            let sut = test.makeSUT(repository)

            await sut.showLogIn()

            #expect(await repository.calls == [.dropPasswordReset])
            #expect(test.router.popToRootCallCount == 1)
        }
    }
}

private extension ForgotPasswordViewModelTests {
    func makeSUT(_ repository: AuthRepositoryMock) -> ForgotPasswordViewModel {
        ForgotPasswordViewModel(repository: repository, router: router)
    }
}
