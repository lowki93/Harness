import SwiftRoutingTestSupport
import Testing
@testable import Harness

@MainActor
struct SecurityViewModelTests {
    @MainActor @Test static func whenShowChangeEmail_thenPushesTheRoute() {
        let router = RouterSpy(root: AppRoute.home)
        let sut = SecurityViewModel(repository: PasskeyRepositoryMock(), router: router)

        sut.showChangeEmail()

        #expect(router.pushedRoutes.map { $0 as? AppRoute } == [.changeEmail])
    }

    @MainActor @Test static func whenShowChangePassword_thenPushesTheRoute() {
        let router = RouterSpy(root: AppRoute.home)
        let sut = SecurityViewModel(repository: PasskeyRepositoryMock(), router: router)

        sut.showChangePassword()

        #expect(router.pushedRoutes.map { $0 as? AppRoute } == [.changePassword])
    }

    @MainActor @Test static func whenShowDeleteUser_thenPushesTheRoute() {
        let router = RouterSpy(root: AppRoute.home)
        let sut = SecurityViewModel(repository: PasskeyRepositoryMock(), router: router)

        sut.showDeleteUser()

        #expect(router.pushedRoutes.map { $0 as? AppRoute } == [.deleteUser])
    }

    @MainActor @Test static func whenShowDevices_thenPushesTheRoute() {
        let router = RouterSpy(root: AppRoute.home)
        let sut = SecurityViewModel(repository: PasskeyRepositoryMock(), router: router)

        sut.showDevices()

        #expect(router.pushedRoutes.map { $0 as? AppRoute } == [.devices])
    }

    @MainActor @Test static func givenTwoPasskeys_whenLoad_thenTwoFactorIsOnWithTwoPasskeys() async {
        let repository = PasskeyRepositoryMock(twoFactorResult: .success(TwoFactorStatus(passkeyCount: 2)))
        let sut = SecurityViewModel(repository: repository, router: RouterSpy(root: AppRoute.home))

        await sut.load()

        #expect(sut.twoFactor == TwoFactorStatus(passkeyCount: 2))
        #expect(sut.twoFactor?.isEnabled == true)
        #expect(sut.loadFailed == false)
        #expect(await repository.calls == [.twoFactorStatus])
    }

    @MainActor @Test static func givenNoPasskeys_whenLoad_thenTwoFactorIsOff() async {
        let repository = PasskeyRepositoryMock(twoFactorResult: .success(TwoFactorStatus(passkeyCount: 0)))
        let sut = SecurityViewModel(repository: repository, router: RouterSpy(root: AppRoute.home))

        await sut.load()

        #expect(sut.twoFactor?.isEnabled == false)
    }

    @MainActor @Test static func givenNotLoadedYet_thenNoStatusAndNoFailure() {
        let sut = SecurityViewModel(repository: PasskeyRepositoryMock(), router: RouterSpy(root: AppRoute.home))

        #expect(sut.twoFactor == nil)
        #expect(sut.loadFailed == false)
    }

    @MainActor @Test static func givenTransportFailure_whenLoad_thenShowsNoStatusAndFlagsTheFailure() async {
        let repository = PasskeyRepositoryMock(twoFactorResult: .failure(.transport))
        let sut = SecurityViewModel(repository: repository, router: RouterSpy(root: AppRoute.home))

        await sut.load()

        #expect(sut.twoFactor == nil)
        #expect(sut.loadFailed)
    }
}
