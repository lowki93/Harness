import SwiftRoutingTestSupport
import Testing
@testable import Harness

@MainActor
struct ConfirmEmailViewModelTests {
    let router = RouterSpy(root: AppRoute.home)
    let clock = ClockMock()

    enum Load {
        @MainActor @Test static func givenPendingChange_whenLoad_thenShowsItsEmailAndStartsTheCountdown() async {
            let test = ConfirmEmailViewModelTests()
            var started = test.clock.sleeperStarted.makeAsyncIterator()
            let sut = test.makeSUT(UserRepositoryMock(pendingEmail: "new@example.com"))

            await sut.load()
            await started.next()

            #expect(sut.email == "new@example.com")
            #expect(sut.resendSecondsRemaining == 60)
            #expect(test.router.popToRootCallCount == 0)
        }

        @MainActor @Test static func givenNoPendingChange_whenLoad_thenGoesBackToTheSignedInScreen() async {
            let test = ConfirmEmailViewModelTests()
            let sut = test.makeSUT(UserRepositoryMock(pendingEmail: nil))

            await sut.load()

            #expect(test.router.popToRootCallCount == 1)
        }
    }

    enum Gating {
        @MainActor @Test static func givenNoCode_whenInspected_thenCannotVerify() {
            let sut = ConfirmEmailViewModelTests().makeSUT(UserRepositoryMock())

            #expect(!sut.canVerify)
        }

        @MainActor @Test(arguments: ["4", "48", "482", "4829", "48297"])
        static func givenFewerThanSixDigits_whenInspected_thenCannotVerify(code: String) {
            let sut = ConfirmEmailViewModelTests().makeSUT(UserRepositoryMock())

            sut.code = code

            #expect(!sut.canVerify)
        }

        @MainActor @Test static func givenSixDigits_whenInspected_thenCanVerifyAndSendsNothing() async {
            let repository = UserRepositoryMock()
            let sut = ConfirmEmailViewModelTests().makeSUT(repository)

            sut.code = "482971"

            #expect(sut.canVerify)
            #expect(await repository.calls.isEmpty)
        }

        @MainActor @Test static func givenPastedText_whenCodeChanges_thenKeepsOnlyUpToSixDigits() {
            let sut = ConfirmEmailViewModelTests().makeSUT(UserRepositoryMock())

            sut.code = "Your code is 48297199"

            #expect(sut.code == "482971")
        }

        @MainActor @Test static func givenFewerThanSixDigits_whenVerify_thenSendsNothing() async {
            let repository = UserRepositoryMock()
            let sut = ConfirmEmailViewModelTests().makeSUT(repository)
            sut.code = "4829"

            await sut.verify()

            #expect(await repository.calls.isEmpty)
        }
    }

    enum Verify {
        @MainActor @Test static func givenRightCode_whenVerify_thenConfirmsAndPopsToRoot() async throws {
            let repository = UserRepositoryMock()
            let test = ConfirmEmailViewModelTests()
            let sut = test.makeSUT(repository)
            sut.code = "482971"

            await sut.verify()

            #expect(await repository.calls == [.confirmEmailChange(code: try #require(VerificationCode("482971")))])
            #expect(test.router.popToRootCallCount == 1)
            #expect(sut.error == nil)
            #expect(sut.codeError == nil)
        }

        @MainActor @Test(arguments: [AuthError.incorrectCode, .codeExpired])
        static func givenWrongOrExpiredCode_whenVerify_thenShowsTheCodeErrorNotTheBanner(error: AuthError) async {
            let test = ConfirmEmailViewModelTests()
            let sut = test.makeSUT(UserRepositoryMock(changeResult: .failure(error)))
            sut.code = "482971"

            await sut.verify()

            #expect(sut.codeError == error)
            #expect(sut.error == nil)
            #expect(sut.code == "482971")
            #expect(test.router.popToRootCallCount == 0)
        }

        @MainActor @Test static func givenCodeError_whenTheCodeIsEdited_thenTheErrorGoes() async {
            let sut = ConfirmEmailViewModelTests().makeSUT(UserRepositoryMock(changeResult: .failure(.incorrectCode)))
            sut.code = "482971"
            await sut.verify()

            sut.code = "48297"

            #expect(sut.codeError == nil)
        }

        @MainActor @Test static func givenEmailTaken_whenVerify_thenShowsTheBannerAndStays() async {
            let test = ConfirmEmailViewModelTests()
            let sut = test.makeSUT(UserRepositoryMock(changeResult: .failure(.emailTaken)))
            sut.code = "482971"

            await sut.verify()

            #expect(sut.error == .emailTaken)
            #expect(test.router.popToRootCallCount == 0)
        }

        @MainActor @Test(arguments: [AuthError.transport, .unexpected, .tooManyAttempts])
        static func givenOtherFailure_whenVerify_thenShowsTheBannerAndStays(error: AuthError) async {
            let test = ConfirmEmailViewModelTests()
            let sut = test.makeSUT(UserRepositoryMock(changeResult: .failure(error)))
            sut.code = "482971"

            await sut.verify()

            #expect(sut.error == error)
            #expect(sut.codeError == nil)
            #expect(test.router.popToRootCallCount == 0)
        }

        @MainActor @Test(arguments: [AuthError.sessionExpired, .signedOut])
        static func givenSessionEnded_whenVerify_thenShowsNoError(error: AuthError) async {
            let test = ConfirmEmailViewModelTests()
            let sut = test.makeSUT(UserRepositoryMock(changeResult: .failure(error)))
            sut.code = "482971"

            await sut.verify()

            #expect(sut.error == nil)
            #expect(sut.codeError == nil)
            #expect(test.router.popToRootCallCount == 0)
        }

        @MainActor @Test static func givenCallInFlight_whenInspected_thenIsSendingAndCannotVerifyAgain() async {
            let repository = UserRepositoryMock(holdsChanges: true)
            let sut = ConfirmEmailViewModelTests().makeSUT(repository)
            sut.code = "482971"

            let task = Task { await sut.verify() }
            var started = repository.heldCallStarted.makeAsyncIterator()
            await started.next()

            #expect(sut.isSending)
            #expect(!sut.canVerify)

            await repository.release()
            await task.value
            #expect(!sut.isSending)
        }
    }

    enum Resend {
        @MainActor @Test static func givenCountdown_whenTimeAdvances_thenCountsDownEverySecondAndEnds() async {
            let test = ConfirmEmailViewModelTests()
            var started = test.clock.sleeperStarted.makeAsyncIterator()
            let sut = test.makeSUT(UserRepositoryMock(pendingEmail: "new@example.com"))
            await sut.load()
            await started.next()

            for expected in stride(from: 59, through: 1, by: -1) {
                test.clock.advance(by: .seconds(1))
                await started.next()
                #expect(sut.resendSecondsRemaining == expected)
                #expect(sut.isCoolingDown)
            }
            test.clock.advance(by: .seconds(1))
            await test.settle { !sut.isCoolingDown }

            #expect(sut.resendSecondsRemaining == 0)
            #expect(sut.canResend)
        }

        @MainActor @Test static func givenCountdownRunning_whenResend_thenSendsNothing() async {
            let test = ConfirmEmailViewModelTests()
            var started = test.clock.sleeperStarted.makeAsyncIterator()
            let repository = UserRepositoryMock(pendingEmail: "new@example.com")
            let sut = test.makeSUT(repository)
            await sut.load()
            await started.next()

            await sut.resend()

            #expect(await repository.calls.filter { $0 == .resendEmailChange }.isEmpty)
        }

        @MainActor @Test static func givenCountdownEnded_whenResend_thenCallsTheRepositoryAndRestartsTheCountdown() async {
            let test = ConfirmEmailViewModelTests()
            var started = test.clock.sleeperStarted.makeAsyncIterator()
            let repository = UserRepositoryMock(pendingEmail: "new@example.com")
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

            #expect(await repository.calls.filter { $0 == .resendEmailChange }.count == 1)
            #expect(sut.resendSecondsRemaining == 60)
            #expect(!sut.canResend)
        }

        @MainActor @Test static func givenCountdownEnded_whenResendIsThrottled_thenShowsTheBannerAndAllowsAnotherTry() async {
            let sut = ConfirmEmailViewModelTests().makeSUT(UserRepositoryMock(changeResult: .failure(.tooManyAttempts)))

            await sut.resend()

            #expect(sut.error == .tooManyAttempts)
            #expect(sut.canResend)
        }

        @MainActor @Test static func givenTransportFailure_whenResend_thenShowsTheBannerAndStays() async {
            let test = ConfirmEmailViewModelTests()
            let sut = test.makeSUT(UserRepositoryMock(changeResult: .failure(.transport)))

            await sut.resend()

            #expect(sut.error == .transport)
            #expect(test.router.popToRootCallCount == 0)
        }

        @MainActor @Test static func givenCodeError_whenResendSucceeds_thenTheOldErrorGoes() async {
            let test = ConfirmEmailViewModelTests()
            let sut = test.makeSUT(UserRepositoryMock(confirmResult: .failure(.codeExpired)))
            sut.code = "482971"
            await sut.verify()
            #expect(sut.codeError == .codeExpired)

            await sut.resend()

            #expect(sut.codeError == nil)
        }
    }

    enum Navigation {
        @MainActor @Test static func whenLeave_thenClearsThePendingChangeWithoutNavigating() async {
            let repository = UserRepositoryMock()
            let test = ConfirmEmailViewModelTests()
            let sut = test.makeSUT(repository)

            await sut.leave()

            #expect(await repository.calls == [.cancelEmailChange])
            #expect(test.router.popCallCount == 0)
        }
    }

    enum IncomingLink {
        private static let code = VerificationCode("482971")!
        private static let other = VerificationCode("113355")!

        @MainActor @Test static func givenMatchedLink_whenItArrives_thenSetsTheCodeWithoutSubmitting() async {
            let repository = UserRepositoryMock(pendingEmail: "new@example.com")
            let test = ConfirmEmailViewModelTests()
            let sut = test.makeSUT(repository)
            await sut.load()

            await repository.emitLink(.confirmEmail(code))
            await test.settle { sut.code == "482971" }

            #expect(sut.code == "482971")
            #expect(await repository.calls.filter { if case .confirmEmailChange = $0 { true } else { false } }.isEmpty)
        }

        @MainActor @Test static func givenTextInTheField_whenMatchedLinkArrives_thenReplacesIt() async {
            let repository = UserRepositoryMock(pendingEmail: "new@example.com")
            let test = ConfirmEmailViewModelTests()
            let sut = test.makeSUT(repository)
            await sut.load()
            sut.code = "12"

            await repository.emitLink(.confirmEmail(code))
            await test.settle { sut.code == "482971" }

            #expect(sut.code == "482971")
        }

        @MainActor @Test static func givenLinkKeptBeforeTheScreenLoads_whenLoad_thenShowsItsCodeAndConsumesIt() async {
            let repository = UserRepositoryMock(pendingEmail: "new@example.com")
            let test = ConfirmEmailViewModelTests()
            let sut = test.makeSUT(repository)
            await repository.emitLink(.confirmEmail(code))

            await sut.load()
            await test.settle { sut.code == "482971" }

            #expect(sut.code == "482971")
            #expect(await repository.calls.contains(.discardLink))
        }

        @MainActor @Test static func givenUnusedLinkReport_whenItArrives_thenShowsTheNoticeAndKeepsTheCode() async {
            let repository = UserRepositoryMock(pendingEmail: "new@example.com")
            let test = ConfirmEmailViewModelTests()
            let sut = test.makeSUT(repository)
            await sut.load()
            sut.code = "123456"

            await repository.emit(.unused)
            await test.settle { sut.linkNotice }

            #expect(sut.linkNotice)
            #expect(sut.code == "123456")
        }

        @MainActor @Test static func givenNotice_whenMatchedLinkArrives_thenClearsTheNotice() async {
            let repository = UserRepositoryMock(pendingEmail: "new@example.com")
            let test = ConfirmEmailViewModelTests()
            let sut = test.makeSUT(repository)
            await sut.load()
            await repository.emit(.unused)
            await test.settle { sut.linkNotice }

            await repository.emitLink(.confirmEmail(code))
            await test.settle { sut.code == "482971" }

            #expect(sut.code == "482971")
            #expect(!sut.linkNotice)
        }
    }
}

private extension ConfirmEmailViewModelTests {
    func makeSUT(_ repository: UserRepositoryMock) -> ConfirmEmailViewModel {
        ConfirmEmailViewModel(repository: repository, clock: clock, router: router)
    }

    /// Lets the main actor run the view model's countdown task until `condition` holds, without any real waiting.
    func settle(until condition: () -> Bool) async {
        for _ in 0..<1_000 where !condition() {
            await Task.yield()
        }
    }
}
