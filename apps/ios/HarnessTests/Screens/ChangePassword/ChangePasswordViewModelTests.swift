import SwiftRoutingTestSupport
import Testing
@testable import Harness

@MainActor
struct ChangePasswordViewModelTests {
    let router = RouterSpy(root: AppRoute.home)

    enum Gating {
        @MainActor @Test static func givenValidForm_whenInspected_thenCanSubmit() {
            let sut = ChangePasswordViewModelTests().makeSUT(UserRepositoryMock())

            #expect(sut.canSubmit)
        }

        @MainActor @Test static func givenEmptyForm_whenInspected_thenCannotSubmit() {
            let sut = ChangePasswordViewModelTests().makeSUT(UserRepositoryMock(), current: "", new: "", confirmation: "")

            #expect(!sut.canSubmit)
        }

        @MainActor @Test static func givenNoCurrentPassword_whenInspected_thenCannotSubmit() {
            let sut = ChangePasswordViewModelTests().makeSUT(UserRepositoryMock(), current: "")

            #expect(!sut.canSubmit)
        }

        @MainActor @Test(arguments: ["short12", String(repeating: "a", count: 129)])
        static func givenNewPasswordOutsideTheLengthRule_whenInspected_thenCannotSubmit(password: String) {
            let sut = ChangePasswordViewModelTests().makeSUT(UserRepositoryMock(), new: password, confirmation: password)

            #expect(!sut.canSubmit)
        }

        @MainActor @Test static func givenDifferentConfirmation_whenInspected_thenCannotSubmit() {
            let sut = ChangePasswordViewModelTests().makeSUT(UserRepositoryMock(), confirmation: "new-secret2")

            #expect(!sut.canSubmit)
        }
    }

    enum Validation {
        @MainActor @Test static func givenShortNewPassword_whenFocusLeavesIt_thenShowsInvalidPassword() {
            let sut = ChangePasswordViewModelTests().makeSUT(UserRepositoryMock(), new: "short12", confirmation: "short12")

            sut.fieldDidLoseFocus(.newPassword)

            #expect(sut.newPasswordError == .invalidPassword)
        }

        @MainActor @Test static func givenUntouchedField_whenFocusLeavesIt_thenShowsNothing() {
            let sut = ChangePasswordViewModel(repository: UserRepositoryMock(), router: RouterSpy(root: AppRoute.home))

            sut.fieldDidLoseFocus(.newPassword)

            #expect(sut.newPasswordError == nil)
        }

        @MainActor @Test static func givenDifferentConfirmation_whenFocusLeavesIt_thenShowsPasswordsDiffer() {
            let sut = ChangePasswordViewModelTests().makeSUT(UserRepositoryMock(), confirmation: "new-secret2")

            sut.fieldDidLoseFocus(.confirmation)

            #expect(sut.confirmationError == .passwordsDiffer)
        }

        @MainActor @Test static func givenShownErrors_whenTheValuesBecomeValid_thenTheErrorsGo() {
            let sut = ChangePasswordViewModelTests().makeSUT(UserRepositoryMock(), new: "short12", confirmation: "other")
            sut.fieldDidLoseFocus(.newPassword)
            sut.fieldDidLoseFocus(.confirmation)

            sut.newPassword = "new-secret1"
            sut.confirmation = "new-secret1"

            #expect(sut.newPasswordError == nil)
            #expect(sut.confirmationError == nil)
        }

        @MainActor @Test static func givenInvalidForm_whenSubmit_thenShowsEveryErrorAndSendsNothing() async {
            let repository = UserRepositoryMock()
            let sut = ChangePasswordViewModelTests().makeSUT(repository, new: "short12", confirmation: "other")

            await sut.submit()

            #expect(sut.newPasswordError == .invalidPassword)
            #expect(sut.confirmationError == .passwordsDiffer)
            #expect(await repository.calls.isEmpty)
        }
    }

    enum Submit {
        @MainActor @Test static func givenValidForm_whenSubmit_thenChangesThePasswordAndPopsToRoot() async {
            let repository = UserRepositoryMock()
            let test = ChangePasswordViewModelTests()
            let sut = test.makeSUT(repository)

            await sut.submit()

            #expect(await repository.calls == [.changePassword(currentPassword: "old-secret", newPassword: .fixture("new-secret1"))])
            #expect(test.router.popToRootCallCount == 1)
            #expect(sut.error == nil)
        }

        @MainActor @Test static func givenIncorrectPassword_whenSubmit_thenShowsTheFieldErrorAndStays() async {
            let test = ChangePasswordViewModelTests()
            let sut = test.makeSUT(UserRepositoryMock(changeResult: .failure(.incorrectPassword)))

            await sut.submit()

            #expect(sut.currentPasswordError == .incorrectPassword)
            #expect(sut.error == nil)
            #expect(test.router.popToRootCallCount == 0)
        }

        @MainActor @Test static func givenIncorrectPasswordShown_whenTheCurrentPasswordIsEdited_thenTheErrorGoes() async {
            let sut = ChangePasswordViewModelTests().makeSUT(UserRepositoryMock(changeResult: .failure(.incorrectPassword)))
            await sut.submit()

            sut.currentPassword = "old-secret2"

            #expect(sut.currentPasswordError == nil)
        }

        @MainActor @Test static func givenTooManyAttempts_whenSubmit_thenShowsTheBanner() async {
            let sut = ChangePasswordViewModelTests().makeSUT(UserRepositoryMock(changeResult: .failure(.tooManyAttempts)))

            await sut.submit()

            #expect(sut.error == .tooManyAttempts)
            #expect(sut.currentPasswordError == nil)
        }

        @MainActor @Test(arguments: [AuthError.transport, .unexpected])
        static func givenTransportOrUnexpected_whenSubmit_thenShowsTheBannerAndKeepsTheForm(error: AuthError) async {
            let test = ChangePasswordViewModelTests()
            let sut = test.makeSUT(UserRepositoryMock(changeResult: .failure(error)))

            await sut.submit()

            #expect(sut.error == error)
            #expect(sut.newPassword == "new-secret1")
            #expect(test.router.popToRootCallCount == 0)
        }

        @MainActor @Test(arguments: [AuthError.sessionExpired, .signedOut])
        static func givenSessionEnded_whenSubmit_thenShowsNoErrorAndLeavesTheSwapToTheSessionState(error: AuthError) async {
            let test = ChangePasswordViewModelTests()
            let sut = test.makeSUT(UserRepositoryMock(changeResult: .failure(error)))

            await sut.submit()

            #expect(sut.error == nil)
            #expect(sut.currentPasswordError == nil)
            #expect(test.router.popToRootCallCount == 0)
        }

        @MainActor @Test static func givenCallInFlight_whenInspected_thenIsSubmittingAndCannotSubmitAgain() async {
            let repository = UserRepositoryMock(holdsChanges: true)
            let sut = ChangePasswordViewModelTests().makeSUT(repository)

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
            let test = ChangePasswordViewModelTests()
            let sut = test.makeSUT(repository)

            sut.cancel()

            #expect(test.router.popCallCount == 1)
            #expect(await repository.calls.isEmpty)
        }
    }
}

private extension ChangePasswordViewModelTests {
    func makeSUT(
        _ repository: UserRepositoryMock,
        current: String = "old-secret",
        new: String = "new-secret1",
        confirmation: String = "new-secret1"
    ) -> ChangePasswordViewModel {
        let sut = ChangePasswordViewModel(repository: repository, router: router)
        sut.currentPassword = current
        sut.newPassword = new
        sut.confirmation = confirmation
        return sut
    }
}
