import Foundation
import SwiftRoutingTestSupport
import Testing
@testable import Harness

@MainActor
struct SecondFactorViewModelTests {
    let router = RouterSpy(root: AuthRoute.logIn)

    enum Load {
        @MainActor @Test static func givenPendingSecondFactor_whenLoad_thenStaysAndOffersTheChoice() async {
            let test = SecondFactorViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(hasPendingSecondFactor: true))

            await sut.load()

            #expect(test.router.popToRootCallCount == 0)
            #expect(sut.step == .choice)
        }

        @MainActor @Test static func givenNoPendingSecondFactor_whenLoad_thenGoesBackToLogIn() async {
            let test = SecondFactorViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(hasPendingSecondFactor: false))

            await sut.load()

            #expect(test.router.popToRootCallCount == 1)
        }
    }

    enum Passkey {
        @MainActor @Test static func givenPasskeyURL_whenUsePasskey_thenOpensItExchangesTheCodeAndEndsWithoutError() async {
            let repository = AuthRepositoryMock()
            let browser = PasskeyBrowserSessionMock(result: .success("hc_abc123"))
            let sut = SecondFactorViewModelTests().makeSUT(repository, browser: browser)

            await sut.usePasskey()

            #expect(await browser.urls == [URL(string: "https://web.example.com/second-factor/mobile#token=sf_abc123")!])
            #expect(await repository.calls == [.passkeyURL, .completePasskey(handoffCode: "hc_abc123")])
            #expect(sut.error == nil)
            #expect(!sut.isWorking)
        }

        @MainActor @Test static func givenNoPendingStep_whenUsePasskey_thenOpensNothingAndGoesBackToLogIn() async {
            let test = SecondFactorViewModelTests()
            let browser = PasskeyBrowserSessionMock()
            let sut = test.makeSUT(AuthRepositoryMock(passkeyURL: nil), browser: browser)

            await sut.usePasskey()

            #expect(await browser.urls.isEmpty)
            #expect(test.router.popToRootCallCount == 1)
        }

        @MainActor @Test static func givenCancelledSheet_whenUsePasskey_thenKeepsTheStepWithAnErrorAndExchangesNothing() async {
            let test = SecondFactorViewModelTests()
            let repository = AuthRepositoryMock()
            let sut = test.makeSUT(repository, browser: PasskeyBrowserSessionMock(result: .failure(.cancelled)))

            await sut.usePasskey()

            #expect(sut.error == .passkeyRejected)
            #expect(sut.step == .choice)
            #expect(test.router.popToRootCallCount == 0)
            #expect(await repository.calls == [.passkeyURL, .checkSecondFactor])
            #expect(!sut.isWorking)
        }

        @MainActor @Test(arguments: [PasskeyBrowserError.cancelled, .failed])
        static func givenExpiredStepAndClosedSheet_whenUsePasskey_thenGoesBackToLogInWithoutAnErrorHere(failure: PasskeyBrowserError) async {
            let test = SecondFactorViewModelTests()
            let repository = AuthRepositoryMock(checkResult: .failure(.codeExpired))
            let sut = test.makeSUT(repository, browser: PasskeyBrowserSessionMock(result: .failure(failure)))

            await sut.usePasskey()

            #expect(test.router.popToRootCallCount == 1)
            #expect(sut.error == nil)
            #expect(await repository.calls == [.passkeyURL, .checkSecondFactor])
        }

        @MainActor @Test static func givenCheckFailsOtherwise_whenSheetClosed_thenKeepsTheStepWithPasskeyRejected() async {
            let test = SecondFactorViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(checkResult: .failure(.transport)), browser: PasskeyBrowserSessionMock(result: .failure(.cancelled)))

            await sut.usePasskey()

            #expect(sut.error == .passkeyRejected)
            #expect(test.router.popToRootCallCount == 0)
        }

        @MainActor @Test static func givenFailedSheet_whenUsePasskey_thenKeepsTheStepWithAnError() async {
            let test = SecondFactorViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(), browser: PasskeyBrowserSessionMock(result: .failure(.failed)))

            await sut.usePasskey()

            #expect(sut.error == .passkeyRejected)
            #expect(test.router.popToRootCallCount == 0)
        }

        @MainActor @Test(arguments: [AuthError.transport, .unexpected, .passkeyRejected, .tooManyAttempts])
        static func givenFailedExchange_whenUsePasskey_thenKeepsTheStepWithTheError(error: AuthError) async {
            let test = SecondFactorViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(secondFactorResult: .failure(error)))

            await sut.usePasskey()

            #expect(sut.error == error)
            #expect(test.router.popToRootCallCount == 0)
        }

        @MainActor @Test static func givenExpiredStep_whenUsePasskey_thenGoesBackToLogInWithoutAnErrorHere() async {
            let test = SecondFactorViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(secondFactorResult: .failure(.codeExpired)))

            await sut.usePasskey()

            #expect(test.router.popToRootCallCount == 1)
            #expect(sut.error == nil)
        }

        @MainActor @Test static func givenStaleStep_whenUsePasskey_thenGoesBackToLogIn() async {
            let test = SecondFactorViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(secondFactorResult: .failure(.signedOut)))

            await sut.usePasskey()

            #expect(test.router.popToRootCallCount == 1)
        }

        @MainActor @Test static func givenExchangeInFlight_whenUsePasskeyAgain_thenIsIgnored() async {
            let repository = AuthRepositoryMock(holdsAuthentication: true)
            let browser = PasskeyBrowserSessionMock()
            let sut = SecondFactorViewModelTests().makeSUT(repository, browser: browser)
            var started = repository.heldCallStarted.makeAsyncIterator()

            let first = Task { await sut.usePasskey() }
            await started.next()
            #expect(sut.isWorking)
            await sut.usePasskey()
            await repository.release()
            await first.value

            #expect(await browser.urls.count == 1)
            #expect(!sut.isWorking)
        }
    }

    enum EmailCode {
        @MainActor @Test static func givenChoice_whenShowEmailCode_thenSendsTheCodeAndShowsTheCodeStep() async {
            let repository = AuthRepositoryMock()
            let sut = SecondFactorViewModelTests().makeSUT(repository)

            await sut.showEmailCode()

            #expect(await repository.calls == [.sendSecondFactorEmailCode])
            #expect(sut.step == .emailCode)
            #expect(sut.error == nil)
        }

        @MainActor @Test(arguments: [AuthError.tooManyAttempts, .transport, .unexpected])
        static func givenSendFailure_whenShowEmailCode_thenStaysOnTheChoiceWithTheError(error: AuthError) async {
            let test = SecondFactorViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(sendEmailCodeResult: .failure(error)))

            await sut.showEmailCode()

            #expect(sut.step == .choice)
            #expect(sut.error == error)
            #expect(test.router.popToRootCallCount == 0)
        }

        @MainActor @Test static func givenExpiredStep_whenShowEmailCode_thenGoesBackToLogIn() async {
            let test = SecondFactorViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(sendEmailCodeResult: .failure(.codeExpired)))

            await sut.showEmailCode()

            #expect(test.router.popToRootCallCount == 1)
            #expect(sut.step == .choice)
        }

        @MainActor @Test static func givenCodeStep_whenShowChoice_thenGoesBackToTheChoiceAndClearsTheCode() async {
            let sut = SecondFactorViewModelTests().makeSUT(AuthRepositoryMock())
            await sut.showEmailCode()
            sut.code = "482971"

            sut.showChoice()

            #expect(sut.step == .choice)
            #expect(sut.code.isEmpty)
        }

        @MainActor @Test static func givenCodeStep_whenResend_thenSendsAnotherCode() async {
            let repository = AuthRepositoryMock()
            let sut = SecondFactorViewModelTests().makeSUT(repository)
            await sut.showEmailCode()

            await sut.resend()

            #expect(await repository.calls == [.sendSecondFactorEmailCode, .sendSecondFactorEmailCode])
        }

        @MainActor @Test(arguments: [("482971", "482971"), ("48 29-71", "482971"), ("4829711", "482971"), ("ab12", "12")])
        static func givenTypedOrPastedText_whenCodeChanges_thenKeepsOnlySixDigits(typed: String, expected: String) {
            let sut = SecondFactorViewModelTests().makeSUT(AuthRepositoryMock())

            sut.code = typed

            #expect(sut.code == expected)
        }

        @MainActor @Test static func givenFewerThanSixDigits_thenCannotVerify() {
            let sut = SecondFactorViewModelTests().makeSUT(AuthRepositoryMock())
            sut.code = "48297"

            #expect(!sut.canVerify)
        }

        @MainActor @Test static func givenSixDigits_whenVerify_thenSendsTheCode() async throws {
            let repository = AuthRepositoryMock()
            let sut = SecondFactorViewModelTests().makeSUT(repository)
            sut.code = "482971"

            await sut.verify()

            #expect(await repository.calls == [.verifySecondFactorEmailCode(code: try #require(VerificationCode("482971")))])
            #expect(sut.codeError == nil)
            #expect(sut.error == nil)
        }

        @MainActor @Test static func givenIncompleteCode_whenVerify_thenSendsNothing() async {
            let repository = AuthRepositoryMock()
            let sut = SecondFactorViewModelTests().makeSUT(repository)
            sut.code = "4829"

            await sut.verify()

            #expect(await repository.calls.isEmpty)
        }

        @MainActor @Test static func givenWrongCode_whenVerify_thenShowsTheCodeErrorAndKeepsTheStep() async {
            let test = SecondFactorViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(secondFactorResult: .failure(.incorrectCode)))
            sut.code = "482971"

            await sut.verify()

            #expect(sut.codeError == .incorrectCode)
            #expect(sut.error == nil)
            #expect(test.router.popToRootCallCount == 0)
        }

        @MainActor @Test static func givenCodeError_whenCodeIsEdited_thenTheErrorGoes() async {
            let sut = SecondFactorViewModelTests().makeSUT(AuthRepositoryMock(secondFactorResult: .failure(.incorrectCode)))
            sut.code = "482971"
            await sut.verify()

            sut.code = "48297"

            #expect(sut.codeError == nil)
        }

        @MainActor @Test static func givenTooManyWrongCodes_whenVerify_thenGoesBackToLogIn() async {
            let test = SecondFactorViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(secondFactorResult: .failure(.codeExpired)))
            sut.code = "482971"

            await sut.verify()

            #expect(test.router.popToRootCallCount == 1)
            #expect(sut.codeError == nil)
        }

        @MainActor @Test static func givenTransportFailure_whenVerify_thenShowsTheBannerError() async {
            let sut = SecondFactorViewModelTests().makeSUT(AuthRepositoryMock(secondFactorResult: .failure(.transport)))
            sut.code = "482971"

            await sut.verify()

            #expect(sut.error == .transport)
            #expect(sut.codeError == nil)
        }
    }

    enum Leave {
        @MainActor @Test static func whenShowLogIn_thenDropsTheStepAndPopsToLogIn() async {
            let test = SecondFactorViewModelTests()
            let repository = AuthRepositoryMock()
            let sut = test.makeSUT(repository)

            await sut.showLogIn()

            #expect(await repository.calls == [.dropSecondFactor])
            #expect(test.router.popToRootCallCount == 1)
        }
    }
}

extension SecondFactorViewModelTests {
    func makeSUT(_ repository: AuthRepositoryMock, browser: PasskeyBrowserSessionMock = PasskeyBrowserSessionMock()) -> SecondFactorViewModel {
        SecondFactorViewModel(repository: repository, browserSession: browser, router: router)
    }
}
