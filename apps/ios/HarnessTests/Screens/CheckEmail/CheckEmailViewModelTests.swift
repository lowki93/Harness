import SwiftRoutingTestSupport
import Testing
@testable import Harness

@MainActor
struct CheckEmailViewModelTests {
    let router = RouterSpy(root: AuthRoute.logIn)
    let clock = ClockMock()

    enum Load {
        @MainActor @Test static func givenPendingVerification_whenLoad_thenShowsItsEmail() async {
            let test = CheckEmailViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(pendingEmail: "ada@example.com"))

            await sut.load()

            #expect(sut.email == "ada@example.com")
            #expect(test.router.popToRootCallCount == 0)
        }

        @MainActor @Test static func givenNoPendingVerification_whenLoad_thenGoesBackToLogIn() async {
            let test = CheckEmailViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(pendingEmail: nil))

            await sut.load()

            #expect(test.router.popToRootCallCount == 1)
        }
    }

    enum Gating {
        @MainActor @Test static func givenNoCode_whenInspected_thenCannotVerify() {
            let sut = CheckEmailViewModelTests().makeSUT(AuthRepositoryMock())

            #expect(!sut.canVerify)
        }

        @MainActor @Test(arguments: ["4", "48", "482", "4829", "48297"])
        static func givenFewerThanSixDigits_whenInspected_thenCannotVerify(code: String) {
            let sut = CheckEmailViewModelTests().makeSUT(AuthRepositoryMock())

            sut.code = code

            #expect(!sut.canVerify)
        }

        @MainActor @Test static func givenSixDigits_whenInspected_thenCanVerifyAndSendsNothing() async {
            let repository = AuthRepositoryMock()
            let sut = CheckEmailViewModelTests().makeSUT(repository)

            sut.code = "482971"

            #expect(sut.canVerify)
            #expect(await repository.calls.isEmpty)
        }

        @MainActor @Test(arguments: [
            ("482 971", "482971"),
            ("48297199", "482971"),
            ("ab12cd", "12"),
            ("Your code is 482971", "482971"),
        ])
        static func givenPastedText_whenCodeChanges_thenKeepsOnlyUpToSixDigits(pasted: String, expected: String) {
            let sut = CheckEmailViewModelTests().makeSUT(AuthRepositoryMock())

            sut.code = pasted

            #expect(sut.code == expected)
        }

        @MainActor @Test static func givenFewerThanSixDigits_whenVerify_thenSendsNothing() async {
            let repository = AuthRepositoryMock()
            let sut = CheckEmailViewModelTests().makeSUT(repository)
            sut.code = "4829"

            await sut.verify()

            #expect(await repository.calls.isEmpty)
        }
    }

    enum Verify {
        @MainActor @Test static func givenSixDigits_whenVerify_thenVerifiesWithTheCodeWithoutNavigating() async throws {
            let repository = AuthRepositoryMock()
            let test = CheckEmailViewModelTests()
            let sut = test.makeSUT(repository)
            sut.code = "482971"

            await sut.verify()

            #expect(await repository.calls == [.verify(code: try #require(VerificationCode("482971")))])
            #expect(sut.error == nil)
            #expect(sut.codeError == nil)
            #expect(test.router.popToRootCallCount == 0)
            #expect(test.router.popCallCount == 0)
        }

        @MainActor @Test(arguments: [AuthError.incorrectCode, .codeExpired])
        static func givenWrongOrExpiredCode_whenVerify_thenShowsTheCodeErrorNotTheBanner(error: AuthError) async {
            let repository = AuthRepositoryMock(verifyResult: .failure(error))
            let sut = CheckEmailViewModelTests().makeSUT(repository)
            sut.code = "482971"

            await sut.verify()

            #expect(sut.codeError == error)
            #expect(sut.error == nil)
            #expect(sut.code == "482971")
        }

        @MainActor @Test static func givenCodeError_whenTheCodeIsEdited_thenTheErrorGoes() async {
            let repository = AuthRepositoryMock(verifyResult: .failure(.incorrectCode))
            let sut = CheckEmailViewModelTests().makeSUT(repository)
            sut.code = "482971"
            await sut.verify()

            sut.code = "48297"

            #expect(sut.codeError == nil)
        }

        @MainActor @Test static func givenBannerError_whenVerifyAgain_thenClearsItFirst() async {
            let repository = AuthRepositoryMock(verifyResult: .failure(.transport))
            let sut = CheckEmailViewModelTests().makeSUT(repository)
            sut.code = "482971"
            await sut.verify()
            #expect(sut.error == .transport)

            await sut.verify()

            #expect(await repository.calls.count == 2)
        }

        @MainActor @Test static func givenTooManyAttempts_whenVerify_thenShowsTheBanner() async {
            let repository = AuthRepositoryMock(verifyResult: .failure(.tooManyAttempts))
            let sut = CheckEmailViewModelTests().makeSUT(repository)
            sut.code = "482971"

            await sut.verify()

            #expect(sut.error == .tooManyAttempts)
            #expect(sut.codeError == nil)
        }

        @MainActor @Test(arguments: [AuthError.transport, .unexpected])
        static func givenTransportOrUnexpectedError_whenVerify_thenShowsTheBannerAndStays(error: AuthError) async {
            let repository = AuthRepositoryMock(verifyResult: .failure(error))
            let test = CheckEmailViewModelTests()
            let sut = test.makeSUT(repository)
            sut.code = "482971"

            await sut.verify()

            #expect(sut.error == error)
            #expect(test.router.popToRootCallCount == 0)
        }

        @MainActor @Test static func givenStaleToken_whenVerify_thenPopsToLogInWithoutAnError() async {
            let repository = AuthRepositoryMock(verifyResult: .failure(.signedOut))
            let test = CheckEmailViewModelTests()
            let sut = test.makeSUT(repository)
            sut.code = "482971"

            await sut.verify()

            #expect(test.router.popToRootCallCount == 1)
            #expect(sut.error == nil)
            #expect(sut.codeError == nil)
        }

        @MainActor @Test static func givenRequestInFlight_whenInspected_thenIsSendingAndCannotVerifyAgain() async {
            let repository = AuthRepositoryMock(holdsAuthentication: true)
            let sut = CheckEmailViewModelTests().makeSUT(repository)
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

    enum Navigation {
        @MainActor @Test static func whenShowLogIn_thenPopsToLogInWithoutCallingTheRepository() async {
            let repository = AuthRepositoryMock()
            let test = CheckEmailViewModelTests()
            let sut = test.makeSUT(repository)

            sut.showLogIn()

            #expect(test.router.popToRootCallCount == 1)
            #expect(await repository.calls.isEmpty)
        }
    }

    enum Resend {
        @MainActor @Test static func givenScreenShown_whenLoad_thenCountdownStartsAtSixtySeconds() async {
            let test = CheckEmailViewModelTests()
            var started = test.clock.sleeperStarted.makeAsyncIterator()
            let sut = test.makeSUT(AuthRepositoryMock())

            await sut.load()
            await started.next()

            #expect(sut.resendSecondsRemaining == 60)
            #expect(sut.isCoolingDown)
            #expect(!sut.canResend)
        }

        @MainActor @Test static func givenCountdown_whenTimeAdvances_thenCountsDownEverySecondAndEnds() async {
            let test = CheckEmailViewModelTests()
            var started = test.clock.sleeperStarted.makeAsyncIterator()
            let sut = test.makeSUT(AuthRepositoryMock())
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
            let test = CheckEmailViewModelTests()
            var started = test.clock.sleeperStarted.makeAsyncIterator()
            let repository = AuthRepositoryMock()
            let sut = test.makeSUT(repository)
            await sut.load()
            await started.next()

            await sut.resend()

            #expect(await repository.calls.filter { $0 == .resendVerification }.isEmpty)
        }

        @MainActor @Test static func givenCountdownEnded_whenResend_thenCallsTheRepositoryAndRestartsTheCountdown() async {
            let test = CheckEmailViewModelTests()
            var started = test.clock.sleeperStarted.makeAsyncIterator()
            let repository = AuthRepositoryMock()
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

            #expect(await repository.calls.filter { $0 == .resendVerification }.count == 1)
            #expect(sut.resendSecondsRemaining == 60)
            #expect(!sut.canResend)
        }

        @MainActor @Test static func givenCountdownEnded_whenResendIsThrottled_thenShowsTheBannerAndAllowsAnotherTry() async {
            let test = CheckEmailViewModelTests()
            let repository = AuthRepositoryMock(resendResult: .failure(.tooManyAttempts))
            let sut = test.makeSUT(repository)

            await sut.resend()

            #expect(sut.error == .tooManyAttempts)
            #expect(sut.canResend)
        }

        @MainActor @Test static func givenTransportFailure_whenResend_thenShowsTheBannerAndStays() async {
            let test = CheckEmailViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(resendResult: .failure(.transport)))

            await sut.resend()

            #expect(sut.error == .transport)
            #expect(test.router.popToRootCallCount == 0)
        }

        @MainActor @Test static func givenStaleToken_whenResend_thenPopsToLogInWithoutAnError() async {
            let test = CheckEmailViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(resendResult: .failure(.signedOut)))

            await sut.resend()

            #expect(test.router.popToRootCallCount == 1)
            #expect(sut.error == nil)
        }

        @MainActor @Test static func givenCodeError_whenResendSucceeds_thenTheOldErrorGoes() async {
            let test = CheckEmailViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(verifyResult: .failure(.codeExpired)))
            sut.code = "482971"
            await sut.verify()
            #expect(sut.codeError == .codeExpired)

            await sut.resend()

            #expect(sut.codeError == nil)
        }
    }

    enum IncomingLink {
        private static let code = VerificationCode("482971")!
        private static let other = VerificationCode("113355")!

        @MainActor @Test static func givenMatchedLink_whenItArrives_thenSetsTheCodeWithoutSubmitting() async {
            let repository = AuthRepositoryMock()
            let test = CheckEmailViewModelTests()
            let sut = test.makeSUT(repository)
            await sut.load()

            await repository.emitLink(.verifyEmail(code))
            await test.settle { sut.code == "482971" }

            #expect(sut.code == "482971")
            #expect(await repository.calls.filter { if case .verify = $0 { true } else { false } }.isEmpty)
        }

        @MainActor @Test static func givenTextInTheField_whenMatchedLinkArrives_thenReplacesIt() async {
            let repository = AuthRepositoryMock()
            let test = CheckEmailViewModelTests()
            let sut = test.makeSUT(repository)
            await sut.load()
            sut.code = "12"

            await repository.emitLink(.verifyEmail(code))
            await test.settle { sut.code == "482971" }

            #expect(sut.code == "482971")
        }

        @MainActor @Test static func givenLinkOfAnotherFlow_whenItArrives_thenKeepsTheCode() async {
            let repository = AuthRepositoryMock()
            let test = CheckEmailViewModelTests()
            let sut = test.makeSUT(repository)
            await sut.load()

            await repository.emitLink(.verifyEmail(code))
            await repository.emitLink(.resetPassword(other))
            await repository.finishLinks()
            await test.settle { false }

            #expect(sut.code == "482971")
        }

        @MainActor @Test static func givenLinkKeptBeforeTheScreenLoads_whenLoad_thenShowsItsCodeAndConsumesIt() async {
            let repository = AuthRepositoryMock()
            let test = CheckEmailViewModelTests()
            let sut = test.makeSUT(repository)
            await repository.emitLink(.verifyEmail(code))

            await sut.load()
            await test.settle { sut.code == "482971" }

            #expect(sut.code == "482971")
            #expect(await repository.calls.contains(.discardLink))
        }

        @MainActor @Test static func givenUnusedLinkReport_whenItArrives_thenShowsTheNoticeAndKeepsTheCode() async {
            let repository = AuthRepositoryMock()
            let test = CheckEmailViewModelTests()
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
            let test = CheckEmailViewModelTests()
            let sut = test.makeSUT(repository)
            await sut.load()
            await repository.emit(.unused)
            await test.settle { sut.linkNotice }

            await repository.emitLink(.verifyEmail(code))
            await test.settle { sut.code == "482971" }

            #expect(sut.code == "482971")
            #expect(!sut.linkNotice)
        }
    }
}

private extension CheckEmailViewModelTests {
    func makeSUT(_ repository: AuthRepositoryMock) -> CheckEmailViewModel {
        CheckEmailViewModel(repository: repository, clock: clock, router: router)
    }

    /// Lets the main actor run the view model's countdown task until `condition` holds, without any real waiting.
    func settle(until condition: () -> Bool) async {
        for _ in 0..<1_000 where !condition() {
            await Task.yield()
        }
    }
}
