import SwiftRouting

@MainActor
final class SecurityViewModel {
    private let router: any RouterModel

    init(router: any RouterModel) {
        self.router = router
    }

    func showChangeEmail() {
        router.push(AppRoute.changeEmail)
    }

    func showChangePassword() {
        router.push(AppRoute.changePassword)
    }

    func showDeleteUser() {
        router.push(AppRoute.deleteUser)
    }
}
