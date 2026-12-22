import SwiftRouting
import SwiftRoutingTestSupport
import Testing
@testable import Harness

@MainActor
struct LogInViewModelTests {
    let router = RouterSpy(root: AuthRoute.logIn)
    let users = UserRepositoryMock()

    enum ForgotPassword {
        @MainActor @Test static func givenTypedEmail_whenShowForgotPassword_thenHandsItToTheRepositoryAndPushesForgotPassword() async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            sut.email = "  Ada@Example.com "

            await sut.showForgotPassword()

            #expect(await repository.calls == [.rememberResetEmail("Ada@Example.com")])
            #expect(test.router.pushedRoutes.map { $0 as? AuthRoute } == [.forgotPassword])
        }

        @MainActor @Test static func givenNoEmailTyped_whenShowForgotPassword_thenStillPushesForgotPassword() async {
            let test = LogInViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock())

            await sut.showForgotPassword()

            #expect(test.router.pushedRoutes.map { $0 as? AuthRoute } == [.forgotPassword])
        }
    }

    enum SignOutNotice {
        @MainActor @Test static func givenSessionExpiredReason_whenLoad_thenShowsTheExpiredMessage() async {
            let users = UserRepositoryMock(signOutReason: .sessionExpired)
            let test = LogInViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(), users: users)

            await sut.load()

            #expect(sut.error == .sessionExpired)
            // `load()` also starts the link observer, whose `incomingLinks` call may land before or after.
            #expect(await users.calls.filter { $0 != .incomingLinks } == [.consumeSignOutReason])
        }

        @MainActor @Test static func givenUserDeletedReason_whenLoad_thenShowsTheDeletedNoticeAndNoError() async {
            let users = UserRepositoryMock(signOutReason: .userDeleted)
            let test = LogInViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(), users: users)

            await sut.load()

            #expect(sut.notice == .userDeleted)
            #expect(sut.error == nil)
        }

        @MainActor @Test static func givenNoReason_whenLoad_thenShowsNoMessage() async {
            let test = LogInViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(), users: UserRepositoryMock(signOutReason: nil))

            await sut.load()

            #expect(sut.error == nil)
        }

        @MainActor @Test static func givenNothingLoaded_whenCreated_thenShowsNoMessage() {
            let test = LogInViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock())

            #expect(sut.error == nil)
        }
    }

    enum Submit {
        @MainActor @Test static func givenCredentials_whenSubmit_thenLogsInWithoutNavigating() async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            sut.email = " ada@example.com "
            sut.password = "secret123"

            await sut.submit()

            #expect(await repository.calls == [.logIn(email: .fixture("ada@example.com"), password: "secret123")])
            #expect(!test.didNavigate)
        }

        @MainActor @Test static func givenMixedCaseEmail_whenSubmit_thenLogsInWithTheLowerCasedEmail() async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            sut.email = "Ada@Example.com"
            sut.password = "secret123"

            await sut.submit()

            #expect(await repository.calls == [.logIn(email: .fixture("ada@example.com"), password: "secret123")])
        }

        @MainActor @Test static func givenPasswordBelowTheSignUpMinimum_whenSubmit_thenStillLogsIn() async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            sut.email = "ada@example.com"
            sut.password = "abc"

            await sut.submit()

            #expect(await repository.calls == [.logIn(email: .fixture("ada@example.com"), password: "abc")])
        }

        @MainActor @Test(arguments: [
            ("", "", CredentialsError?.some(.missingEmail), CredentialsError?.some(.missingPassword)),
            ("ada@example.com", "", nil, .missingPassword),
            ("", "secret123", .missingEmail, nil),
            ("   ", "secret123", .missingEmail, nil),
        ])
        static func givenMissingInput_whenSubmit_thenShowsEachMissingFieldWithoutCallingTheRepository(
            email: String, password: String, emailError: CredentialsError?, passwordError: CredentialsError?
        ) async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            sut.email = email
            sut.password = password

            await sut.submit()

            #expect(sut.emailError == emailError)
            #expect(sut.passwordError == passwordError)
            #expect(sut.error == nil)
            #expect(await repository.calls.isEmpty)
            #expect(!test.didNavigate)
        }

        @MainActor @Test(arguments: ["ada", "x@y.z", "ada..b@example.com", "é@example.com"])
        static func givenMalformedEmail_whenSubmit_thenShowsIncorrectCredentialsWithoutCallingTheRepository(email: String) async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            sut.email = email
            sut.password = "secret123"

            await sut.submit()

            #expect(sut.error == .invalidCredentials)
            #expect(await repository.calls.isEmpty)
            #expect(!test.didNavigate)
        }

        @MainActor @Test static func givenVeryLongPassword_whenSubmit_thenSendsItWithoutAnyClientRule() async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            let long = String(repeating: "a", count: 300)
            sut.email = "ada@example.com"
            sut.password = long

            await sut.submit()

            #expect(await repository.calls == [.logIn(email: .fixture("ada@example.com"), password: long)])
        }

        @MainActor @Test(arguments: [
            AuthError.invalidCredentials, .tooManyAttempts, .invalidInput, .transport, .unexpected, .signedOut,
        ])
        static func givenRepositoryFailure_whenSubmit_thenShowsTheErrorAndKeepsTheInput(error: AuthError) async {
            let repository = AuthRepositoryMock(authResult: .failure(error))
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            sut.email = "ada@example.com"
            sut.password = "secret123"

            await sut.submit()

            #expect(sut.error == error)
            #expect(sut.email == "ada@example.com")
            #expect(sut.password == "secret123")
            #expect(!sut.isSending)
            #expect(!test.didNavigate)
        }

        @MainActor @Test static func givenMissingInputShown_whenSubmitWithInput_thenClearsIt() async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            await sut.submit()
            sut.email = "ada@example.com"
            sut.password = "secret123"

            await sut.submit()

            #expect(sut.emailError == nil)
            #expect(sut.passwordError == nil)
        }

        @MainActor @Test static func givenAPreviousMessage_whenSubmitSucceeds_thenClearsIt() async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository, users: UserRepositoryMock(signOutReason: .sessionExpired))
            sut.email = "ada@example.com"
            sut.password = "secret123"
            await sut.load()

            await sut.submit()

            #expect(sut.error == nil)
        }
    }

    enum Validity {
        @MainActor @Test(arguments: [("", ""), ("ada@example.com", ""), ("", "secret123"), ("   ", "secret123")])
        static func givenEmptyEmailOrPassword_whenInspected_thenCannotSubmit(email: String, password: String) {
            let sut = LogInViewModelTests().makeSUT(AuthRepositoryMock())
            sut.email = email
            sut.password = password

            #expect(!sut.canSubmit)
        }

        @MainActor @Test(arguments: ["ada@example.com", "ada"])
        static func givenEmailAndPassword_whenInspected_thenCanSubmitWithoutFocusChange(email: String) {
            let sut = LogInViewModelTests().makeSUT(AuthRepositoryMock())
            sut.email = email
            sut.password = "abc"

            #expect(sut.canSubmit)
            #expect(sut.emailError == nil)
            #expect(sut.passwordError == nil)
        }
    }

    enum FocusChange {
        @MainActor @Test static func givenEditedEmptyFields_whenTheyLoseFocus_thenShowsEachMissingError() {
            let sut = LogInViewModelTests().makeSUT(AuthRepositoryMock())
            sut.email = "a"
            sut.email = ""
            sut.password = "a"
            sut.password = ""

            sut.fieldDidLoseFocus(.email)
            sut.fieldDidLoseFocus(.password)

            #expect(sut.emailError == .missingEmail)
            #expect(sut.passwordError == .missingPassword)
        }

        @MainActor @Test static func givenUntouchedFields_whenTheyLoseFocus_thenShowsNoError() {
            let sut = LogInViewModelTests().makeSUT(AuthRepositoryMock())

            sut.fieldDidLoseFocus(.email)
            sut.fieldDidLoseFocus(.password)

            #expect(sut.emailError == nil)
            #expect(sut.passwordError == nil)
        }

        @MainActor @Test static func givenOnlyEmailEdited_whenEmailLosesFocus_thenPasswordShowsNoError() {
            let sut = LogInViewModelTests().makeSUT(AuthRepositoryMock())
            sut.email = "a"
            sut.email = ""

            sut.fieldDidLoseFocus(.email)

            #expect(sut.emailError == .missingEmail)
            #expect(sut.passwordError == nil)
        }

        @MainActor @Test static func givenShownError_whenValueBecomesValid_thenClearsItAtOnce() {
            let sut = LogInViewModelTests().makeSUT(AuthRepositoryMock())
            sut.email = "a"
            sut.email = ""
            sut.fieldDidLoseFocus(.email)

            sut.email = "a"

            #expect(sut.emailError == nil)
        }

        @MainActor @Test static func givenNoShownError_whenValueBecomesEmpty_thenDoesNotShowOneWhileTyping() {
            let sut = LogInViewModelTests().makeSUT(AuthRepositoryMock())
            sut.password = "a"

            sut.password = ""

            #expect(sut.passwordError == nil)
        }
    }

    enum Sending {
        @MainActor @Test static func givenRequestInFlight_whenInspected_thenIsSendingAndCannotSubmit() async {
            let repository = AuthRepositoryMock(holdsAuthentication: true)
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            sut.email = "ada@example.com"
            sut.password = "secret123"

            let task = Task { await sut.submit() }
            var started = repository.heldCallStarted.makeAsyncIterator()
            await started.next()

            #expect(sut.isSending)
            #expect(!sut.canSubmit)

            await repository.release()
            await task.value
            #expect(!sut.isSending)
        }

        @MainActor @Test static func givenRequestInFlight_whenSubmitAgain_thenSendsOnlyOneRequest() async {
            let repository = AuthRepositoryMock(holdsAuthentication: true)
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            sut.email = "ada@example.com"
            sut.password = "secret123"

            let task = Task { await sut.submit() }
            var started = repository.heldCallStarted.makeAsyncIterator()
            await started.next()
            await sut.submit()
            await repository.release()
            await task.value

            #expect(await repository.calls.count == 1)
        }
    }

    enum Verification {
        @MainActor @Test static func givenUnverifiedUser_whenSubmit_thenPushesTheCheckEmailRoute() async {
            let router = RouterSpy(root: AuthRoute.logIn)
            let repository = AuthRepositoryMock(authResult: .success(.verificationRequired(email: "ada@example.com")))
            let sut = LogInViewModel(authRepository: repository, userRepository: UserRepositoryMock(), router: router)
            sut.email = "ada@example.com"
            sut.password = "secret123"

            await sut.submit()

            #expect(router.pushedRoutes.map { $0 as? AuthRoute } == [.checkEmail])
            #expect(sut.error == nil)
        }

        @MainActor @Test static func givenWrongPassword_whenSubmit_thenShowsIncorrectCredentialsAndDoesNotNavigate() async {
            let router = RouterSpy(root: AuthRoute.logIn)
            let repository = AuthRepositoryMock(authResult: .failure(.invalidCredentials))
            let sut = LogInViewModel(authRepository: repository, userRepository: UserRepositoryMock(), router: router)
            sut.email = "ada@example.com"
            sut.password = "bad"

            await sut.submit()

            #expect(sut.error == .invalidCredentials)
            #expect(router.pushedRoutes.isEmpty)
        }

        @MainActor @Test static func givenTooManyAttempts_whenSubmit_thenShowsTheBannerAndDoesNotNavigate() async {
            let router = RouterSpy(root: AuthRoute.logIn)
            let repository = AuthRepositoryMock(authResult: .failure(.tooManyAttempts))
            let sut = LogInViewModel(authRepository: repository, userRepository: UserRepositoryMock(), router: router)
            sut.email = "ada@example.com"
            sut.password = "secret123"

            await sut.submit()

            #expect(sut.error == .tooManyAttempts)
            #expect(router.pushedRoutes.isEmpty)
        }
    }

    enum Navigation {
        @MainActor @Test static func whenShowSignUp_thenPushesTheSignUpRoute() {
            let router = RouterSpy(root: AuthRoute.logIn)
            let sut = LogInViewModel(authRepository: AuthRepositoryMock(), userRepository: UserRepositoryMock(), router: router)

            sut.showSignUp()

            #expect(router.pushedRoutes.map { $0 as? AuthRoute } == [.signUp])
        }
    }

    enum OpenLink {
        private static let code = VerificationCode("482971")!

        /// D32 cold launch: the link was kept before this view model started, and it reads it when it starts.
        @MainActor @Test static func givenLinkKeptBeforeStart_whenLoad_thenReadsItAndPushesTheCodeScreen() async {
            let repository = AuthRepositoryMock()
            let users = UserRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository, users: users)
            await repository.emitLink(.verifyEmail(code))

            await sut.load()

            await repository.finishLinks()
            await users.finishLinks()
            await sut.linksFinished()

            #expect(test.router.pushedRoutes.map { $0 as? AuthRoute } == [.checkEmail])
        }

        /// D30: the pending flow's code screen is not shown (Back to log in), so the link opens it again.
        /// The root screen's `.task` is cancelled once a screen is pushed: the view model's own observer must keep running.
        @MainActor @Test static func givenLoadTaskCancelledByAPush_whenLinkArrivesWithAnotherScreenShown_thenPopsToRootAndShowsTheNotice() async {
            let repository = AuthRepositoryMock(pendingEmail: nil, pendingResetEmail: nil)
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            let loading = Task { await sut.load() }
            await loading.value
            loading.cancel()
            test.router.currentRoute = AnyRoute(AuthRoute.signUp)

            await repository.emitLink(.verifyEmail(code))

            await repository.finishLinks()
            await test.users.finishLinks()
            await sut.linksFinished()

            #expect(sut.notice == .codeLinkNotUsed)
        }

        @MainActor @Test static func givenLoadTaskCancelledByAPush_whenLinkOfAnotherFlowArrivesOnACodeScreen_thenReportsTheNoticeToIt() async {
            let repository = AuthRepositoryMock(pendingEmail: nil, pendingResetEmail: "ada@example.com")
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            let loading = Task { await sut.load() }
            await loading.value
            loading.cancel()
            test.router.currentRoute = AnyRoute(AuthRoute.resetPassword)

            await repository.emitLink(.verifyEmail(code))

            await repository.finishLinks()
            await test.users.finishLinks()
            await sut.linksFinished()

            #expect(await repository.calls.contains(.reportUnusedLink))
            #expect(test.router.popToRootCallCount == 0)
        }

        @MainActor @Test static func givenLoadedTwice_whenLinkArrives_thenItIsHandledOnce() async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)
            await sut.load()
            await sut.load()

            await repository.emitLink(.verifyEmail(code))

            await repository.finishLinks()
            await test.users.finishLinks()
            await sut.linksFinished()

            #expect(test.router.pushedRoutes.map { $0 as? AuthRoute } == [.checkEmail])
            #expect(await repository.calls.filter { $0 == .incomingLinks }.count == 1)
            #expect(await test.users.calls.filter { $0 == .incomingLinks }.count == 1)
        }

        @MainActor @Test(arguments: [
            (AuthLink.verifyEmail(code), AuthRoute.checkEmail),
            (AuthLink.resetPassword(code), AuthRoute.resetPassword),
        ])
        static func givenMatchingPendingFlowWithoutItsCodeScreen_whenLink_thenPushesTheCodeScreenAndKeepsTheLink(link: AuthLink, route: AuthRoute) async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)

            await sut.handle(LinkEvent.link(link))

            #expect(test.router.pushedRoutes.map { $0 as? AuthRoute } == [route])
            #expect(test.router.popToRootCallCount == 0)
            #expect(sut.notice == nil)
            #expect(await repository.calls.contains(.discardLink) == false)
        }

        @MainActor @Test static func givenMatchingPendingFlowWithItsCodeScreenShown_whenLink_thenLeavesItToTheCodeScreen() async {
            let repository = AuthRepositoryMock()
            let test = LogInViewModelTests()
            test.router.currentRoute = AnyRoute(AuthRoute.checkEmail)
            let sut = test.makeSUT(repository)

            await sut.handle(LinkEvent.link(.verifyEmail(code)))

            #expect(test.router.pushedRoutes.isEmpty)
            #expect(test.router.popToRootCallCount == 0)
            #expect(sut.notice == nil)
            #expect(await repository.calls.contains(.discardLink) == false)
        }

        @MainActor @Test(arguments: [AuthLink.verifyEmail(code), .resetPassword(code)])
        static func givenNoPendingFlowAndNoCodeScreen_whenLink_thenPopsToRootShowsTheNoticeAndDiscardsTheLink(link: AuthLink) async {
            let repository = AuthRepositoryMock(pendingEmail: nil, pendingResetEmail: nil)
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository)

            await sut.handle(LinkEvent.link(link))

            #expect(test.router.popToRootCallCount == 1)
            #expect(test.router.pushedRoutes.isEmpty)
            #expect(sut.notice == .codeLinkNotUsed)
            #expect(await repository.calls.contains(.discardLink))
        }

        /// D31: a code screen is shown, so nothing is popped and the notice shows there.
        @MainActor @Test static func givenNoPendingFlowAndACodeScreenShown_whenLink_thenReportsTheNoticeToItWithoutPopping() async {
            let repository = AuthRepositoryMock(pendingEmail: nil, pendingResetEmail: "ada@example.com")
            let test = LogInViewModelTests()
            test.router.currentRoute = AnyRoute(AuthRoute.resetPassword)
            let sut = test.makeSUT(repository)

            await sut.handle(LinkEvent.link(.verifyEmail(code)))

            #expect(test.router.popToRootCallCount == 0)
            #expect(test.router.pushedRoutes.isEmpty)
            #expect(sut.notice == nil)
            #expect(await repository.calls.contains(.reportUnusedLink))
            #expect(await repository.calls.contains(.discardLink))
        }

        @MainActor @Test static func givenLinkOfTheSignedInFlow_whenLink_thenPopsToRootAndShowsTheNotice() async {
            let repository = AuthRepositoryMock()
            let users = UserRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(repository, users: users)

            await sut.handle(LinkEvent.link(AppLink.confirmEmail(code)))

            #expect(test.router.popToRootCallCount == 1)
            #expect(sut.notice == .codeLinkNotUsed)
            #expect(await users.calls == [.discardLink])
        }

        @MainActor @Test static func givenLinkOfTheSignedInFlowAndACodeScreenShown_whenLink_thenReportsTheNoticeToItWithoutPopping() async {
            let repository = AuthRepositoryMock()
            let users = UserRepositoryMock()
            let test = LogInViewModelTests()
            test.router.currentRoute = AnyRoute(AuthRoute.checkEmail)
            let sut = test.makeSUT(repository, users: users)

            await sut.handle(LinkEvent.link(AppLink.confirmEmail(code)))

            #expect(test.router.popToRootCallCount == 0)
            #expect(await repository.calls == [.reportUnusedLink])
            #expect(await users.calls == [.discardLink])
        }

        /// AC7: a malformed code link opens nothing; with no code screen shown it takes the AC4 notice.
        @MainActor @Test static func givenMalformedLinkAndNoCodeScreen_whenHandle_thenPopsToRootAndShowsTheNotice() async {
            let users = UserRepositoryMock()
            let test = LogInViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(), users: users)

            await sut.handle(LinkEvent<AppLink>.malformed)

            #expect(test.router.popToRootCallCount == 1)
            #expect(sut.notice == .codeLinkNotUsed)
            #expect(await users.calls == [.discardLink])
        }

        @MainActor @Test static func givenMalformedLinkAndACodeScreenShown_whenHandle_thenChangesNothing() async {
            let repository = AuthRepositoryMock()
            let users = UserRepositoryMock()
            let test = LogInViewModelTests()
            test.router.currentRoute = AnyRoute(AuthRoute.checkEmail)
            let sut = test.makeSUT(repository, users: users)

            await sut.handle(LinkEvent<AppLink>.malformed)

            #expect(test.router.popToRootCallCount == 0)
            #expect(test.router.pushedRoutes.isEmpty)
            #expect(sut.notice == nil)
            #expect(await repository.calls.isEmpty)
            #expect(await users.calls == [.discardLink])
        }

        @MainActor @Test static func givenUnusedEvent_whenHandle_thenIgnoresIt() async {
            let test = LogInViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock())

            await sut.handle(LinkEvent<AuthLink>.unused)

            #expect(test.router.popToRootCallCount == 0)
            #expect(sut.notice == nil)
        }
    }

    enum SecondFactor {
        @MainActor @Test static func givenSecondFactorRequired_whenSubmit_thenPushesTheSecondFactorRoute() async {
            let router = RouterSpy(root: AuthRoute.logIn)
            let repository = AuthRepositoryMock(authResult: .success(.secondFactorRequired))
            let sut = LogInViewModel(authRepository: repository, userRepository: UserRepositoryMock(), router: router)
            sut.email = "ada@example.com"
            sut.password = "secret123"

            await sut.submit()

            #expect(router.pushedRoutes.map { $0 as? AuthRoute } == [.secondFactor])
            #expect(sut.error == nil)
        }

        @MainActor @Test static func givenPasswordChangedNotice_whenLoad_thenShowsIt() async {
            let test = LogInViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(logInNotice: .passwordReset))

            await sut.load()

            #expect(sut.notice == .passwordReset)
            #expect(sut.error == nil)
        }

        @MainActor @Test static func givenExpiredSecondFactorNotice_whenLoad_thenShowsIt() async {
            let test = LogInViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(logInNotice: .secondFactorExpired))

            await sut.load()

            #expect(sut.notice == .secondFactorExpired)
        }

        @MainActor @Test static func givenNoNotice_whenLoad_thenShowsNone() async {
            let test = LogInViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock())

            await sut.load()

            #expect(sut.notice == nil)
        }

        @MainActor @Test static func givenNoticeShown_whenSubmit_thenTheNoticeClears() async {
            let test = LogInViewModelTests()
            let sut = test.makeSUT(AuthRepositoryMock(logInNotice: .passwordReset))
            await sut.load()
            sut.email = "ada@example.com"
            sut.password = "secret123"

            await sut.submit()

            #expect(sut.notice == nil)
        }
    }
}

private extension LogInViewModelTests {
    func makeSUT(_ repository: AuthRepositoryMock, users: UserRepositoryMock? = nil) -> LogInViewModel {
        LogInViewModel(authRepository: repository, userRepository: users ?? self.users, router: router)
    }

    /// Log in never navigates by itself: the session state swaps the root (D59).
    var didNavigate: Bool {
        !router.updatedRoots.isEmpty || !router.pushedRoutes.isEmpty
    }
}
