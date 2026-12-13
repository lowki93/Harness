import SwiftRouting
import SwiftRoutingTestSupport
import Testing
@testable import Harness

@MainActor
struct SignedInViewModelTests {
    enum Email {
        /// The user comes from the signed-in state, so the email shows on the first frame (no storage read).
        @MainActor @Test static func givenSignedInUser_whenCreated_thenShowsItsEmail() {
            let sut = makeSUT(user: User(email: "ada@example.com"))

            #expect(sut.email == "ada@example.com")
        }

        /// The view model is cached by the flow, so a confirmed email change reaches it through the session state (D27).
        @MainActor @Test static func givenEmailChangeConfirmed_whenSessionStateEmits_thenShowsTheNewEmail() async {
            let repository = UserRepositoryMock()
            let sut = makeSUT(user: User(email: "ada@example.com"), users: repository)
            await repository.emit(.signedIn(User(email: "new@example.com")))
            await repository.finishStates()

            await sut.observeSession()

            #expect(sut.email == "new@example.com")
        }

        @MainActor @Test static func givenSignedOutState_whenSessionStateEmits_thenKeepsTheLastEmail() async {
            let repository = UserRepositoryMock()
            let sut = makeSUT(user: User(email: "ada@example.com"), users: repository)
            await repository.emit(.signedOut)
            await repository.finishStates()

            await sut.observeSession()

            #expect(sut.email == "ada@example.com")
        }
    }

    enum ProfileCard {
        /// AC18: nothing in the store yet, the card shows its loading variant with the email alone.
        @MainActor @Test static func givenEmptyStore_whenCreated_thenCardIsLoadingWithOnlyTheEmail() {
            let sut = makeSUT(user: User(email: "ada@example.com"))

            #expect(sut.isLoadingProfile)
            #expect(sut.profile == Profile(email: "ada@example.com"))
        }

        /// AC1-AC3, AC17: a change from another device reaches the card with no action.
        @MainActor @Test static func givenStoreChange_whenObserving_thenCardShowsItWithNoAction() async {
            let repository = UserRepositoryMock()
            let sut = makeSUT(users: repository)
            await repository.emitProfile(.fixture())
            await repository.emitProfile(.fixture(username: "ada2"))
            await repository.finishProfiles()

            await sut.observeProfile()

            #expect(!sut.isLoadingProfile)
            #expect(sut.profile.username == "ada2")
            #expect(await repository.calls.contains(.profile) == false)
        }

        @MainActor @Test static func givenLoadedProfile_whenStoreEmpties_thenCardIsLoadingAgain() async {
            let repository = UserRepositoryMock()
            let sut = makeSUT(users: repository)
            await repository.emitProfile(.fixture())
            await repository.emitProfile(nil)
            await repository.finishProfiles()

            await sut.observeProfile()

            #expect(sut.isLoadingProfile)
        }

        /// AC7: each appear asks the repository, which makes no request while the stream is live.
        @MainActor @Test static func givenScreenShown_whenRefreshProfile_thenAsksTheRepositoryUnlessLive() async {
            let repository = UserRepositoryMock()
            let sut = makeSUT(users: repository)

            await sut.refreshProfile()
            await sut.refreshProfile()

            #expect(await repository.calls == [.refreshProfileUnlessLive, .refreshProfileUnlessLive])
        }

        /// Consistency with web: a failed read with an empty store ends the loading card, it does not stay forever.
        @MainActor @Test static func givenEmptyStore_whenRefreshFails_thenCardFallsBackToTheEmail() async {
            let sut = makeSUT(users: UserRepositoryMock(refreshProfileResult: .failure(.transport)))

            await sut.refreshProfile()

            #expect(!sut.isLoadingProfile)
            #expect(sut.profile == Profile(email: "ada@example.com"))
        }

        @MainActor @Test static func givenLoadedProfile_whenRefreshFails_thenKeepsTheLastProfile() async {
            let repository = UserRepositoryMock(refreshProfileResult: .failure(.transport))
            let sut = makeSUT(users: repository)
            await repository.emitProfile(.fixture())
            await repository.finishProfiles()
            await sut.observeProfile()

            await sut.refreshProfile()

            #expect(sut.profile == .fixture())
        }

        @MainActor @Test static func givenLoadedProfile_whenSessionEmitsNewEmail_thenCardShowsTheNewEmail() async {
            let repository = UserRepositoryMock()
            let sut = makeSUT(users: repository)
            await repository.emitProfile(.fixture())
            await repository.finishProfiles()
            await sut.observeProfile()
            await repository.emit(.signedIn(User(email: "new@example.com")))
            await repository.finishStates()

            await sut.observeSession()

            #expect(sut.profile.email == "new@example.com")
            #expect(sut.profile.username == "ada")
        }
    }

    enum Notifications {
        /// AC12: Settings holds a Notifications row that opens the switch matrix.
        @MainActor @Test static func whenShowNotifications_thenPushesTheNotificationSettingsRoute() {
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(router: router)

            sut.showNotifications()

            #expect(router.pushedRoutes.map { $0 as? AppRoute } == [.notificationSettings])
        }

        @MainActor @Test static func givenShownStatus_whenShowNotifications_thenTheStatusGoes() async {
            let users = UserRepositoryMock(changeStatus: .passwordChanged)
            let sut = makeSUT(users: users)
            await sut.refreshStatus()

            sut.showNotifications()

            #expect(sut.status == nil)
        }
    }

    enum LinkWithAnotherTabSelected {
        private static let code = VerificationCode("482971")!

        /// A link can arrive while Notifications is the selected tab: Settings is brought forward so the code screen is seen.
        @MainActor @Test static func givenPendingEmailChange_whenLink_thenSelectsTheSettingsTabBeforePushing() async {
            let users = UserRepositoryMock(pendingEmail: "new@example.com")
            let tabRouter = TabRouterSpy(root: AppRoute.home)
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(users: users, router: router, tabRouter: tabRouter)

            await sut.handle(LinkEvent.link(AppLink.confirmEmail(code)))

            #expect(tabRouter.changedTabs.map { $0 as? AppTab } == [.settings])
            #expect(router.pushedRoutes.map { $0 as? AppRoute } == [.confirmEmail])
        }

        @MainActor @Test static func givenNoPendingChange_whenLink_thenSelectsTheSettingsTabAndShowsTheNotice() async {
            let users = UserRepositoryMock(pendingEmail: nil)
            let tabRouter = TabRouterSpy(root: AppRoute.home)
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(users: users, router: router, tabRouter: tabRouter)

            await sut.handle(LinkEvent.link(AppLink.confirmEmail(code)))

            #expect(tabRouter.changedTabs.map { $0 as? AppTab } == [.settings])
            #expect(sut.status == .codeLinkNotUsed)
        }

        @MainActor @Test static func givenLinkOfTheSignedOutFlow_whenHandle_thenSelectsTheSettingsTab() async {
            let tabRouter = TabRouterSpy(root: AppRoute.home)
            let sut = makeSUT(tabRouter: tabRouter)

            await sut.handle(LinkEvent.link(AuthLink.verifyEmail(code)))

            #expect(tabRouter.changedTabs.map { $0 as? AppTab } == [.settings])
        }
    }

    enum EditProfile {
        @MainActor @Test static func whenShowProfile_thenPushesTheRoute() {
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(router: router)

            sut.showProfile()

            #expect(router.pushedRoutes.map { $0 as? AppRoute } == [.profile])
        }

        @MainActor @Test static func givenShownStatus_whenShowProfile_thenTheStatusGoes() async {
            let sut = makeSUT(users: UserRepositoryMock(changeStatus: .emailChanged))
            await sut.refreshStatus()

            sut.showProfile()

            #expect(sut.status == nil)
        }
    }

    enum Status {
        @MainActor @Test static func givenNoChange_whenRefreshStatus_thenShowsNothing() async {
            let sut = makeSUT()

            await sut.refreshStatus()

            #expect(sut.status == nil)
        }

        @MainActor @Test(arguments: [ChangeStatus.passwordChanged, .emailChanged])
        static func givenPendingStatus_whenRefreshStatus_thenShowsItOnce(status: ChangeStatus) async {
            let repository = UserRepositoryMock(changeStatus: status)
            let sut = makeSUT(users: repository)

            await sut.refreshStatus()

            #expect(sut.status == status)
            #expect(await repository.calls == [.consumeChangeStatus])
        }
    }

    enum Navigation {
        @MainActor @Test static func givenShownStatus_whenShowSecurity_thenTheStatusGoes() async {
            let sut = makeSUT(users: UserRepositoryMock(changeStatus: .emailChanged))
            await sut.refreshStatus()
            #expect(sut.status == .emailChanged)

            sut.showSecurity()

            #expect(sut.status == nil)
        }

        @MainActor @Test static func whenShowSecurity_thenPushesTheRoute() {
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(router: router)

            sut.showSecurity()

            #expect(router.pushedRoutes.map { $0 as? AppRoute } == [.security])
        }
    }

    enum LogOut {
        /// The state change swaps the root (D59): the view model only ends the session.
        @MainActor @Test static func whenLogOut_thenOnlyCallsTheRepository() async {
            let repository = AuthRepositoryMock()
            let sut = makeSUT(auth: repository)

            await sut.logOut()

            #expect(await repository.calls == [.logOut])
        }

        @MainActor @Test static func givenIdle_whenCreated_thenIsNotLoggingOut() {
            let sut = makeSUT()

            #expect(!sut.isLoggingOut)
        }

        @MainActor @Test static func givenLogOutInFlight_thenIsLoggingOutUntilItReturns() async {
            let repository = AuthRepositoryMock(holdsLogOut: true)
            let sut = makeSUT(auth: repository)

            let logOut = Task { await sut.logOut() }
            var started = repository.heldCallStarted.makeAsyncIterator()
            await started.next()
            #expect(sut.isLoggingOut)
            await repository.release()
            await logOut.value

            #expect(await repository.calls == [.logOut])
        }
    }

    enum OpenLink {
        private static let code = VerificationCode("482971")!

        @MainActor @Test static func givenLinkKeptBeforeStart_whenLoad_thenReadsItAndPushesTheCodeScreen() async {
            let users = UserRepositoryMock(pendingEmail: "new@example.com")
            let auth = AuthRepositoryMock()
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(auth: auth, users: users, router: router)
            await users.emitLink(.confirmEmail(code))

            sut.load()

            await users.finishLinks()
            await auth.finishLinks()
            await sut.linksFinished()

            #expect(router.pushedRoutes.map { $0 as? AppRoute } == [.confirmEmail])
        }

        @MainActor @Test static func givenLoadedTwice_whenLinkArrives_thenItIsHandledOnce() async {
            let users = UserRepositoryMock(pendingEmail: "new@example.com")
            let auth = AuthRepositoryMock()
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(auth: auth, users: users, router: router)
            sut.load()
            sut.load()

            await users.emitLink(.confirmEmail(code))

            await users.finishLinks()
            await auth.finishLinks()
            await sut.linksFinished()

            #expect(router.pushedRoutes.map { $0 as? AppRoute } == [.confirmEmail])
            #expect(await users.calls.filter { $0 == .incomingLinks }.count == 1)
            #expect(await auth.calls.filter { $0 == .incomingLinks }.count == 1)
        }

        @MainActor @Test static func givenLoadTaskCancelledByAPush_whenLinkArrivesWithAnotherScreenShown_thenPopsToRootAndShowsTheNotice() async {
            let users = UserRepositoryMock(pendingEmail: nil)
            let auth = AuthRepositoryMock()
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(auth: auth, users: users, router: router)
            sut.load()
            router.currentRoute = AnyRoute(AppRoute.security)

            await users.emitLink(.confirmEmail(code))

            await users.finishLinks()
            await auth.finishLinks()
            await sut.linksFinished()

            #expect(sut.status == .codeLinkNotUsed)
        }

        @MainActor @Test static func givenLoadTaskCancelledByAPush_whenLinkOfAnotherFlowArrivesOnConfirmEmail_thenReportsTheNoticeToIt() async {
            let users = UserRepositoryMock(pendingEmail: "new@example.com")
            let auth = AuthRepositoryMock()
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(auth: auth, users: users, router: router)
            sut.load()
            router.currentRoute = AnyRoute(AppRoute.confirmEmail)

            await auth.emitLink(.verifyEmail(code))

            await users.finishLinks()
            await auth.finishLinks()
            await sut.linksFinished()

            #expect(await users.calls.contains(.reportUnusedLink))
            #expect(router.popToRootCallCount == 0)
        }

        /// D30: the confirm screen is not shown, the email change is pending: the link opens it again.
        @MainActor @Test static func givenPendingEmailChangeWithoutItsCodeScreen_whenLink_thenPushesConfirmEmailAndKeepsTheLink() async {
            let users = UserRepositoryMock(pendingEmail: "new@example.com")
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(users: users, router: router)

            await sut.handle(LinkEvent.link(AppLink.confirmEmail(code)))

            #expect(router.pushedRoutes.map { $0 as? AppRoute } == [.confirmEmail])
            #expect(router.popToRootCallCount == 0)
            #expect(sut.status == nil)
            #expect(await users.calls.contains(.discardLink) == false)
        }

        @MainActor @Test static func givenPendingEmailChangeWithItsCodeScreenShown_whenLink_thenLeavesItToTheCodeScreen() async {
            let users = UserRepositoryMock(pendingEmail: "new@example.com")
            let router = RouterSpy(root: AppRoute.home)
            router.currentRoute = AnyRoute(AppRoute.confirmEmail)
            let sut = makeSUT(users: users, router: router)

            await sut.handle(LinkEvent.link(AppLink.confirmEmail(code)))

            #expect(router.pushedRoutes.isEmpty)
            #expect(router.popToRootCallCount == 0)
            #expect(await users.calls.contains(.discardLink) == false)
        }

        @MainActor @Test static func givenNoPendingEmailChangeAndNoCodeScreen_whenLink_thenPopsToRootShowsTheNoticeAndDiscardsTheLink() async {
            let users = UserRepositoryMock(pendingEmail: nil)
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(users: users, router: router)

            await sut.handle(LinkEvent.link(AppLink.confirmEmail(code)))

            #expect(router.popToRootCallCount == 1)
            #expect(sut.status == .codeLinkNotUsed)
            #expect(await users.calls.contains(.discardLink))
        }

        /// super-review-1, D31, AC5: Confirm email is shown with a change pending and a link of the signed-out flow arrives.
        /// Nothing is popped, so the screen stays and the change is not cancelled; the notice shows on that screen.
        @MainActor @Test(arguments: [AuthLink.verifyEmail(code), .resetPassword(code)])
        static func givenConfirmEmailShown_whenLinkOfTheSignedOutFlow_thenKeepsTheStackAndReportsTheNoticeToIt(link: AuthLink) async {
            let auth = AuthRepositoryMock()
            let users = UserRepositoryMock(pendingEmail: "new@example.com")
            let router = RouterSpy(root: AppRoute.home)
            router.currentRoute = AnyRoute(AppRoute.confirmEmail)
            let sut = makeSUT(auth: auth, users: users, router: router)

            await sut.handle(LinkEvent.link(link))

            #expect(router.popToRootCallCount == 0)
            #expect(router.pushedRoutes.isEmpty)
            #expect(sut.status == nil)
            #expect(await users.calls == [.reportUnusedLink])
            #expect(await users.calls.contains(.cancelEmailChange) == false)
            #expect(await auth.calls == [.discardLink])
        }

        @MainActor @Test(arguments: [AuthLink.verifyEmail(code), .resetPassword(code)])
        static func givenNoCodeScreen_whenLinkOfTheSignedOutFlow_thenPopsToRootAndShowsTheNotice(link: AuthLink) async {
            let auth = AuthRepositoryMock()
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(auth: auth, router: router)

            await sut.handle(LinkEvent.link(link))

            #expect(router.popToRootCallCount == 1)
            #expect(sut.status == .codeLinkNotUsed)
            #expect(await auth.calls == [.discardLink])
        }

        @MainActor @Test static func givenMalformedLinkAndNoCodeScreen_whenHandle_thenPopsToRootAndShowsTheNotice() async {
            let users = UserRepositoryMock()
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(users: users, router: router)

            await sut.handle(LinkEvent<AppLink>.malformed)

            #expect(router.popToRootCallCount == 1)
            #expect(sut.status == .codeLinkNotUsed)
            #expect(await users.calls == [.discardLink])
        }

        @MainActor @Test static func givenMalformedLinkAndConfirmEmailShown_whenHandle_thenChangesNothing() async {
            let users = UserRepositoryMock(pendingEmail: "new@example.com")
            let router = RouterSpy(root: AppRoute.home)
            router.currentRoute = AnyRoute(AppRoute.confirmEmail)
            let sut = makeSUT(users: users, router: router)

            await sut.handle(LinkEvent<AppLink>.malformed)

            #expect(router.popToRootCallCount == 0)
            #expect(sut.status == nil)
            #expect(await users.calls == [.discardLink])
        }
    }
}

@MainActor private func makeSUT(
    user: User = User(email: "ada@example.com"),
    auth: AuthRepositoryMock = AuthRepositoryMock(),
    users: UserRepositoryMock = UserRepositoryMock(),
    router: RouterSpy = RouterSpy(root: AppRoute.home),
    tabRouter: (any TabRouterModel)? = nil
) -> SignedInViewModel {
    SignedInViewModel(user: user, authRepository: auth, userRepository: users, router: router, tabRouter: tabRouter)
}
