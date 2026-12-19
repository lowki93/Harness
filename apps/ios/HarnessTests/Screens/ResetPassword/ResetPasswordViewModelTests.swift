import SwiftRoutingTestSupport
import Testing
@testable import Harness

@MainActor
struct ResetPasswordViewModelTests {
    let router = RouterSpy(root: AuthRoute.logIn)
    let clock = ClockMock()

    enum Load {
        @MainActor @Test static func givenPendingReset_whenLoad_thenShowsItsEmail() async {
            let test = ResetPasswordViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(pendingResetEmail: "ada@example.com"))

            await sut.load()

            #expect(sut.email == "ada@example.com")
            #expect(test.router.popToRootCallCount == 0)
        }

        @MainActor @Test static func givenNoPendingReset_whenLoad_thenGoesBackToLogIn() async {
            let test = ResetPasswordViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(pendingResetEmail: nil))

            await sut.load()

            #expect(test.router.popToRootCallCount == 1)
        }
    }

    enum Gating {
        @MainActor @Test static func givenNothingTyped_whenInspected_thenCannotSubmit() {
            let sut = ResetPasswordViewModelTests().makeSUT(AuthRepositoryMock())

            #expect(!sut.canSubmit)
        }

        @MainActor @Test static func givenFewerThanSixDigits_whenInspected_thenCannotSubmit() {
            let sut = ResetPasswordViewModelTests().makeSUT(AuthRepositoryMock())
            sut.code = "48297"
            sut.newPassword = "secret123"

            #expect(!sut.canSubmit)
        }

        @MainActor @Test(arguments: ["", "short", "1234567"])
        static func givenPasswordUnderEightCharacters_whenInspected_thenCannotSubmit(password: String) {
            let sut = ResetPasswordViewModelTests().makeSUT(AuthRepositoryMock())
            sut.code = "482971"
            sut.newPassword = password

            #expect(!sut.canSubmit)
        }

        @MainActor @Test static func givenPasswordOver128Characters_whenInspected_thenCannotSubmit() {
            let sut = ResetPasswordViewModelTests().makeSUT(AuthRepositoryMock())
            sut.code = "482971"
            sut.newPassword = String(repeating: "a", count: 129)

            #expect(!sut.canSubmit)
        }

        @MainActor @Test(arguments: [8, 128])
        static func givenSixDigitsAndPasswordWithinBounds_whenInspected_thenCanSubmitAndSendsNothing(length: Int) async {
            let repository = AuthRepositoryMock()
            let sut = ResetPasswordViewModelTests().makeSUT(repository)
            sut.code = "482971"
            sut.newPassword = String(repeating: "a", count: length)

            #expect(sut.canSubmit)
            #expect(await repository.calls.isEmpty)
        }

        @MainActor @Test(arguments: [
            ("482 971", "482971"),
            ("48297199", "482971"),
            ("ab12cd", "12"),
        ])
        static func givenPastedText_whenCodeChanges_thenKeepsOnlyUpToSixDigits(pasted: String, expected: String) {
            let sut = ResetPasswordViewModelTests().makeSUT(AuthRepositoryMock())

            sut.code = pasted

            #expect(sut.code == expected)
        }

        @MainActor @Test static func givenIncompleteForm_whenSubmit_thenSendsNothing() async {
            let repository = AuthRepositoryMock()
            let sut = ResetPasswordViewModelTests().makeSUT(repository)
            sut.code = "4829"
            sut.newPassword = "secret123"

            await sut.submit()

            #expect(await repository.calls.isEmpty)
        }
    }

    enum FieldError {
        @MainActor @Test static func givenEditedShortPassword_whenFocusLost_thenShowsInvalidPassword() {
            let sut = ResetPasswordViewModelTests().makeSUT(AuthRepositoryMock())
            sut.newPassword = "short"

            sut.passwordDidLoseFocus()

            #expect(sut.passwordError == .invalidPassword)
        }

        @MainActor @Test static func givenUntouchedPassword_whenFocusLost_thenShowsNoError() {
            let sut = ResetPasswordViewModelTests().makeSUT(AuthRepositoryMock())

            sut.passwordDidLoseFocus()

            #expect(sut.passwordError == nil)
        }

        @MainActor @Test static func givenShownError_whenPasswordBecomesValid_thenTheErrorGoes() {
            let sut = ResetPasswordViewModelTests().makeSUT(AuthRepositoryMock())
            sut.newPassword = "short"
            sut.passwordDidLoseFocus()

            sut.newPassword = "secret123"

            #expect(sut.passwordError == nil)
        }
    }

    enum Submit {
        @MainActor @Test static func givenCodeAndPassword_whenSubmit_thenResetsWithoutNavigating() async {
            let test = ResetPasswordViewModelTests()
            let repository = AuthRepositoryMock()
            let sut = test.makeSUT(repository)
            sut.code = "482971"
            sut.newPassword = "secret123"

            await sut.submit()

            #expect(await repository.calls == [.resetPassword(code: VerificationCode("482971")!, newPassword: .fixture("secret123"))])
            #expect(test.router.pushedRoutes.isEmpty)
            #expect(test.router.popToRootCallCount == 0)
            #expect(sut.codeError == nil)
            #expect(sut.error == nil)
            #expect(!sut.isSending)
        }

        @MainActor @Test(arguments: [AuthError.incorrectCode, .codeExpired])
        static func givenCodeRejected_whenSubmit_thenShowsTheCodeErrorAndKeepsThePassword(error: AuthError) async {
            let sut = ResetPasswordViewModelTests().makeSUT(AuthRepositoryMock(resetPasswordResult: .failure(error)))
            sut.code = "482971"
            sut.newPassword = "secret123"

            await sut.submit()

            #expect(sut.codeError == error)
            #expect(sut.error == nil)
            #expect(sut.newPassword == "secret123")
            #expect(!sut.isSending)
        }

        @MainActor @Test(arguments: [AuthError.tooManyAttempts, .transport, .unexpected])
        static func givenOtherFailure_whenSubmit_thenShowsTheBannerAndKeepsThePassword(error: AuthError) async {
            let sut = ResetPasswordViewModelTests().makeSUT(AuthRepositoryMock(resetPasswordResult: .failure(error)))
            sut.code = "482971"
            sut.newPassword = "secret123"

            await sut.submit()

            #expect(sut.error == error)
            #expect(sut.codeError == nil)
            #expect(sut.newPassword == "secret123")
        }

        @MainActor @Test static func givenNoPendingReset_whenSubmit_thenPopsToLogInWithoutAnError() async {
            let test = ResetPasswordViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(resetPasswordResult: .failure(.signedOut)))
            sut.code = "482971"
            sut.newPassword = "secret123"

            await sut.submit()

            #expect(test.router.popToRootCallCount == 1)
            #expect(sut.error == nil)
            #expect(sut.codeError == nil)
        }

        @MainActor @Test static func givenCodeError_whenCodeIsEdited_thenTheErrorGoes() async {
            let sut = ResetPasswordViewModelTests().makeSUT(AuthRepositoryMock(resetPasswordResult: .failure(.incorrectCode)))
            sut.code = "482971"
            sut.newPassword = "secret123"
            await sut.submit()

            sut.code = "48297"

            #expect(sut.codeError == nil)
        }
    }

    enum Resend {
        @MainActor @Test static func givenScreenShown_whenLoad_thenCountdownStartsAtSixtySeconds() async {
            let test = ResetPasswordViewModelTests()
            var started = test.clock.sleeperStarted.makeAsyncIterator()
            let sut = test.makeSUT(AuthRepositoryMock())

            await sut.load()
            await started.next()

            #expect(sut.resendSecondsRemaining == 60)
            #expect(!sut.canResend)
        }

        @MainActor @Test static func givenCountdownRunning_whenResend_thenSendsNothing() async {
            let test = ResetPasswordViewModelTests()
            var started = test.clock.sleeperStarted.makeAsyncIterator()
            let repository = AuthRepositoryMock()
            let sut = test.makeSUT(repository)
            await sut.load()
            await started.next()

            await sut.resend()

            #expect(await repository.calls.filter { if case .requestPasswordReset = $0 { true } else { false } }.isEmpty)
        }

        @MainActor @Test static func givenCountdownEnded_whenResend_thenRequestsAgainForTheEmailAndRestartsTheCountdown() async {
            let test = ResetPasswordViewModelTests()
            var started = test.clock.sleeperStarted.makeAsyncIterator()
            let repository = AuthRepositoryMock(pendingResetEmail: "ada@example.com")
            let sut = test.makeSUT(repository)
            await sut.load()
            await started.next()
            for _ in 1..<60 {
                test.clock.advance(by: .seconds(1))
                await started.next()
            }
            test.clock.advance(by: .seconds(1))
            await test.settle { !sut.isCoolingDown }
            #expect(sut.canResend)

            await sut.resend()
            await started.next()

            #expect(await repository.calls.filter { $0 == .requestPasswordReset(email: .fixture("ada@example.com")) }.count == 1)
            #expect(sut.resendSecondsRemaining == 60)
            #expect(!sut.canResend)
        }

        @MainActor @Test static func givenCountdownEnded_whenResendIsThrottled_thenShowsTheBannerAndAllowsAnotherTry() async {
            let test = ResetPasswordViewModelTests()
            var started = test.clock.sleeperStarted.makeAsyncIterator()
            let sut = test.makeSUT(AuthRepositoryMock(requestResetResult: .failure(.tooManyAttempts)))
            await sut.load()
            await started.next()
            for _ in 1..<60 {
                test.clock.advance(by: .seconds(1))
                await started.next()
            }
            test.clock.advance(by: .seconds(1))
            await test.settle { !sut.isCoolingDown }

            await sut.resend()

            #expect(sut.error == .tooManyAttempts)
            #expect(sut.canResend)
        }
    }

    enum BackToLogIn {
        @MainActor @Test static func givenScreen_whenShowLogIn_thenDropsThePendingResetAndPopsToLogIn() async {
            let test = ResetPasswordViewModelTests()
            let repository = AuthRepositoryMock()
            let sut = test.makeSUT(repository)

            await sut.showLogIn()

            #expect(await repository.calls == [.dropPasswordReset])
            #expect(test.router.popToRootCallCount == 1)
        }
    }

    enum IncomingLink {
        private static let code = VerificationCode("482971")!
        private static let other = VerificationCode("113355")!

        @MainActor @Test static func givenMatchedLink_whenItArrives_thenSetsTheCodeWithoutSubmitting() async {
            let repository = AuthRepositoryMock()
            let test = ResetPasswordViewModelTests()
            let sut = test.makeSUT(repository)
            await sut.load()

            await repository.emitLink(.resetPassword(code))
            await test.settle { sut.code == "482971" }

            #expect(sut.code == "482971")
            #expect(await repository.calls.filter { if case .resetPassword = $0 { true } else { false } }.isEmpty)
        }

        @MainActor @Test static func givenTextInTheField_whenMatchedLinkArrives_thenReplacesIt() async {
            let repository = AuthRepositoryMock()
            let test = ResetPasswordViewModelTests()
            let sut = test.makeSUT(repository)
            await sut.load()
            sut.code = "12"

            await repository.emitLink(.resetPassword(code))
            await test.settle { sut.code == "482971" }

            #expect(sut.code == "482971")
        }

        @MainActor @Test static func givenLinkOfAnotherFlow_whenItArrives_thenKeepsTheCode() async {
            let repository = AuthRepositoryMock()
            let test = ResetPasswordViewModelTests()
            let sut = test.makeSUT(repository)
            await sut.load()

            await repository.emitLink(.resetPassword(code))
            await repository.emitLink(.verifyEmail(other))
            await repository.finishLinks()
            await test.settle { false }

            #expect(sut.code == "482971")
        }

        @MainActor @Test static func givenLinkKeptBeforeTheScreenLoads_whenLoad_thenShowsItsCodeAndConsumesIt() async {
            let repository = AuthRepositoryMock()
            let test = ResetPasswordViewModelTests()
            let sut = test.makeSUT(repository)
            await repository.emitLink(.resetPassword(code))

            await sut.load()
            await test.settle { sut.code == "482971" }

            #expect(sut.code == "482971")
            #expect(await repository.calls.contains(.discardLink))
        }

        @MainActor @Test static func givenUnusedLinkReport_whenItArrives_thenShowsTheNoticeAndKeepsTheCode() async {
            let repository = AuthRepositoryMock()
            let test = ResetPasswordViewModelTests()
            let sut = test.makeSUT(repository)
            await sut.load()
            sut.code = "123456"

            await repository.emit(.unused)
            await test.settle { sut.linkNotice }

            #expect(sut.linkNotice)
            #expect(sut.code == "123456")
        }

        @MainActor @Test static func givenNotice_whenMatchedLinkArrives_thenClearsTheNotice() async {
            let repository = AuthRepositoryMock()
            let test = ResetPasswordViewModelTests()
            let sut = test.makeSUT(repository)
            await sut.load()
            await repository.emit(.unused)
            await test.settle { sut.linkNotice }

            await repository.emitLink(.resetPassword(code))
            await test.settle { sut.code == "482971" }

            #expect(sut.code == "482971")
            #expect(!sut.linkNotice)
        }
    }

    enum PasswordChanged {
        @MainActor @Test static func givenResetWithoutSession_whenSubmit_thenGoesBackToLogInWithoutAnError() async {
            let test = ResetPasswordViewModelTests()
            let repository = AuthRepositoryMock(resetPasswordResult: .success(.passwordChanged))
            let sut = test.makeSUT(repository)
            sut.code = "482971"
            sut.newPassword = "secret123"

            await sut.submit()

            #expect(test.router.popToRootCallCount == 1)
            #expect(sut.error == nil)
            #expect(sut.codeError == nil)
            #expect(!sut.isSending)
        }

        @MainActor @Test static func givenResetWithSession_whenSubmit_thenDoesNotNavigate() async {
            let test = ResetPasswordViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(resetPasswordResult: .success(.signedIn)))
            sut.code = "482971"
            sut.newPassword = "secret123"

            await sut.submit()

            #expect(test.router.popToRootCallCount == 0)
        }
    }
}

private extension ResetPasswordViewModelTests {
    func makeSUT(_ repository: AuthRepositoryMock) -> ResetPasswordViewModel {
        ResetPasswordViewModel(repository: repository, clock: clock, router: router)
    }

    /// Lets the main actor run the view model's countdown task until `condition` holds, without any real waiting.
    func settle(until condition: () -> Bool) async {
        for _ in 0..<1_000 where !condition() {
            await Task.yield()
        }
    }
}
