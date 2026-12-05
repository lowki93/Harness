import SwiftRoutingTestSupport
import Testing
@testable import Harness

@MainActor
struct DeleteUserViewModelTests {
    let router = RouterSpy(root: AppRoute.home)

    enum Gating {
        @MainActor @Test static func givenEmptyPassword_whenInspected_thenCannotSubmit() {
            let sut = DeleteUserViewModelTests().makeSUT(UserRepositoryMock(), password: "")

            #expect(!sut.canSubmit)
        }

        @MainActor @Test static func givenPassword_whenInspected_thenCanSubmit() {
            let sut = DeleteUserViewModelTests().makeSUT(UserRepositoryMock())

            #expect(sut.canSubmit)
        }

        @MainActor @Test static func givenEmptyPassword_whenSubmit_thenSendsNothing() async {
            let repository = UserRepositoryMock()
            let sut = DeleteUserViewModelTests().makeSUT(repository, password: "")

            await sut.submit()

            #expect(await repository.calls.isEmpty)
        }
    }

    enum Submit {
        @MainActor @Test static func givenPassword_whenSubmit_thenDeletesTheUserAndLeavesTheSwapToTheSessionState() async {
            let repository = UserRepositoryMock()
            let test = DeleteUserViewModelTests()
            let sut = test.makeSUT(repository)

            await sut.submit()

            #expect(await repository.calls == [.deleteUser(currentPassword: "old-secret")])
            #expect(sut.error == nil)
            #expect(sut.currentPasswordError == nil)
            #expect(test.router.popToRootCallCount == 0)
        }

        @MainActor @Test static func givenIncorrectPassword_whenSubmit_thenShowsTheFieldError() async {
            let sut = DeleteUserViewModelTests().makeSUT(UserRepositoryMock(changeResult: .failure(.incorrectPassword)))

            await sut.submit()

            #expect(sut.currentPasswordError == .incorrectPassword)
            #expect(sut.error == nil)
        }

        @MainActor @Test static func givenIncorrectPasswordShown_whenThePasswordIsEdited_thenTheErrorGoes() async {
            let sut = DeleteUserViewModelTests().makeSUT(UserRepositoryMock(changeResult: .failure(.incorrectPassword)))
            await sut.submit()

            sut.currentPassword = "old-secret2"

            #expect(sut.currentPasswordError == nil)
        }

        @MainActor @Test(arguments: [AuthError.tooManyAttempts, .transport, .unexpected])
        static func givenOtherFailure_whenSubmit_thenShowsTheBanner(error: AuthError) async {
            let sut = DeleteUserViewModelTests().makeSUT(UserRepositoryMock(changeResult: .failure(error)))

            await sut.submit()

            #expect(sut.error == error)
            #expect(sut.currentPasswordError == nil)
        }

        @MainActor @Test(arguments: [AuthError.sessionExpired, .signedOut])
        static func givenSessionEnded_whenSubmit_thenShowsNothing(error: AuthError) async {
            let sut = DeleteUserViewModelTests().makeSUT(UserRepositoryMock(changeResult: .failure(error)))

            await sut.submit()

            #expect(sut.error == nil)
            #expect(sut.currentPasswordError == nil)
        }

        @MainActor @Test static func givenCallInFlight_whenInspected_thenIsSubmittingAndSendsNoSecondRequest() async {
            let repository = UserRepositoryMock(holdsChanges: true)
            let sut = DeleteUserViewModelTests().makeSUT(repository)

            let task = Task { await sut.submit() }
            var started = repository.heldCallStarted.makeAsyncIterator()
            await started.next()
            await sut.submit()

            #expect(sut.isSubmitting)
            #expect(!sut.canSubmit)
            #expect(await repository.calls == [.deleteUser(currentPassword: "old-secret")])

            await repository.release()
            await task.value
            #expect(!sut.isSubmitting)
        }
    }

    enum Navigation {
        @MainActor @Test static func whenCancel_thenPopsWithoutCallingTheRepository() async {
            let repository = UserRepositoryMock()
            let test = DeleteUserViewModelTests()
            let sut = test.makeSUT(repository)

            sut.cancel()

            #expect(test.router.popCallCount == 1)
            #expect(await repository.calls.isEmpty)
        }
    }
}

private extension DeleteUserViewModelTests {
    func makeSUT(_ repository: UserRepositoryMock, password: String = "old-secret") -> DeleteUserViewModel {
        let sut = DeleteUserViewModel(repository: repository, router: router)
        sut.currentPassword = password
        return sut
    }
}
