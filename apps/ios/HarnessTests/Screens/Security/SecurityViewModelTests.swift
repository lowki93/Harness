import SwiftRoutingTestSupport
import Testing
@testable import Harness

@MainActor
struct SecurityViewModelTests {
    @MainActor @Test static func whenShowChangeEmail_thenPushesTheRoute() {
        let router = RouterSpy(root: AppRoute.home)
        let sut = SecurityViewModel(router: router)

        sut.showChangeEmail()

        #expect(router.pushedRoutes.map { $0 as? AppRoute } == [.changeEmail])
    }

    @MainActor @Test static func whenShowChangePassword_thenPushesTheRoute() {
        let router = RouterSpy(root: AppRoute.home)
        let sut = SecurityViewModel(router: router)

        sut.showChangePassword()

        #expect(router.pushedRoutes.map { $0 as? AppRoute } == [.changePassword])
    }

    @MainActor @Test static func whenShowDeleteUser_thenPushesTheRoute() {
        let router = RouterSpy(root: AppRoute.home)
        let sut = SecurityViewModel(router: router)

        sut.showDeleteUser()

        #expect(router.pushedRoutes.map { $0 as? AppRoute } == [.deleteUser])
    }

    @MainActor @Test static func whenShowDevices_thenPushesTheRoute() {
        let router = RouterSpy(root: AppRoute.home)
        let sut = SecurityViewModel(router: router)

        sut.showDevices()

        #expect(router.pushedRoutes.map { $0 as? AppRoute } == [.devices])
    }
}
