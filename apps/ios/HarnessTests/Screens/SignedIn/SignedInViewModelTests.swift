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
        @MainActor @Test static func givenNothingLoaded_whenCreated_thenCardHasOnlyTheEmail() {
            let sut = makeSUT(user: User(email: "ada@example.com"))

            #expect(sut.profile == Profile(email: "ada@example.com"))
        }

        @MainActor @Test static func givenProfile_whenLoadProfile_thenCardShowsIt() async {
            let repository = UserRepositoryMock(profileResult: .success(.fixture()))
            let sut = makeSUT(users: repository)

            await sut.loadProfile()

            #expect(sut.profile == .fixture())
            #expect(await repository.calls == [.profile])
        }

        /// AC27: each appear reads the profile again, so a change from another client shows.
        @MainActor @Test static func givenLoadedProfile_whenLoadProfileAgain_thenCardFollowsTheServer() async {
            let repository = UserRepositoryMock(profileResult: .success(.fixture(username: "ada2")))
            let sut = makeSUT(users: repository)

            await sut.loadProfile()
            await sut.loadProfile()

            #expect(sut.profile.username == "ada2")
            #expect(await repository.calls == [.profile, .profile])
        }

        @MainActor @Test static func givenLoadedProfile_whenReloadFails_thenKeepsTheLastProfile() async {
            let sut = makeSUT(users: UserRepositoryMock(profileResult: .success(.fixture())))
            await sut.loadProfile()
            let failing = makeSUT(users: UserRepositoryMock(profileResult: .failure(.transport)))

            await failing.loadProfile()

            #expect(sut.profile == .fixture())
            #expect(failing.profile == Profile(email: "ada@example.com"))
        }

        @MainActor @Test static func givenLoadedProfile_whenSessionEmitsNewEmail_thenCardShowsTheNewEmail() async {
            let repository = UserRepositoryMock(profileResult: .success(.fixture()))
            let sut = makeSUT(users: repository)
            await sut.loadProfile()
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
        @MainActor @Test static func givenShownStatus_whenShowChangePassword_thenTheStatusGoes() async {
            let sut = makeSUT(users: UserRepositoryMock(changeStatus: .emailChanged))
            await sut.refreshStatus()
            #expect(sut.status == .emailChanged)

            sut.showChangePassword()

            #expect(sut.status == nil)
        }

        @MainActor @Test static func whenShowChangePassword_thenPushesTheRoute() {
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(router: router)

            sut.showChangePassword()

            #expect(router.pushedRoutes.map { $0 as? AppRoute } == [.changePassword])
        }

        @MainActor @Test static func whenShowDeleteUser_thenPushesTheRoute() {
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(router: router)

            sut.showDeleteUser()

            #expect(router.pushedRoutes.map { $0 as? AppRoute } == [.deleteUser])
        }

        @MainActor @Test static func whenShowChangeEmail_thenPushesTheRoute() {
            let router = RouterSpy(root: AppRoute.home)
            let sut = makeSUT(router: router)

            sut.showChangeEmail()

            #expect(router.pushedRoutes.map { $0 as? AppRoute } == [.changeEmail])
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
}

@MainActor private func makeSUT(
    user: User = User(email: "ada@example.com"),
    auth: AuthRepositoryMock = AuthRepositoryMock(),
    users: UserRepositoryMock = UserRepositoryMock(),
    router: RouterSpy = RouterSpy(root: AppRoute.home)
) -> SignedInViewModel {
    SignedInViewModel(user: user, authRepository: auth, userRepository: users, router: router)
}
