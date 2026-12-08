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

    enum Devices {
        @MainActor @Test static func whenShowDevices_thenPushesTheRoute() {
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(router: router)

            sut.showDevices()

            #expect(router.pushedRoutes.map { $0 as? AppRoute } == [.devices])
        }

        @MainActor @Test static func givenShownStatus_whenShowDevices_thenTheStatusGoes() async {
            let sut = makeSUT(users: UserRepositoryMock(changeStatus: .passwordChanged))
            await sut.refreshStatus()

            sut.showDevices()

            #expect(sut.status == nil)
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

        @MainActor @Test static func givenPendingEmailChange_whenOpenAppLink_thenHandsItToTheRepositoryAndStaysPut() async {
            let users = UserRepositoryMock(opensLinks: true)
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(users: users, router: router)

            await sut.open(.app(.confirmEmail(code)))

            #expect(await users.calls == [.open(.confirmEmail(code))])
            #expect(router.popToRootCallCount == 0)
            #expect(sut.status == nil)
        }

        @MainActor @Test static func givenNoPendingEmailChange_whenOpenAppLink_thenPopsToRootAndShowsTheNotice() async {
            let users = UserRepositoryMock(opensLinks: false)
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(users: users, router: router)

            await sut.open(.app(.confirmEmail(code)))

            #expect(await users.calls == [.open(.confirmEmail(code))])
            #expect(router.popToRootCallCount == 1)
            #expect(sut.status == .codeLinkNotUsed)
        }

        @MainActor @Test(arguments: [AuthLink.verifyEmail(code), .resetPassword(code)])
        static func givenLinkOfTheSignedOutFlow_whenOpen_thenPopsToRootAndShowsTheNoticeWithoutAskingTheRepository(link: AuthLink) async {
            let auth = AuthRepositoryMock()
            let users = UserRepositoryMock()
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(auth: auth, users: users, router: router)

            await sut.open(.auth(link))

            #expect(await auth.calls.isEmpty)
            #expect(await users.calls.isEmpty)
            #expect(router.popToRootCallCount == 1)
            #expect(sut.status == .codeLinkNotUsed)
        }
    }
}

@MainActor private func makeSUT(
    user: User = User(email: "ada@example.com"),
    auth: AuthRepositoryMock = AuthRepositoryMock(),
    users: UserRepositoryMock = UserRepositoryMock(),
    router: RouterSpy = RouterSpy(root: AppRoute.home)
) -> SignedInViewModel {
    SignedInViewModel(user: user, authRepository: auth, userRepository: users, router: router)
}
