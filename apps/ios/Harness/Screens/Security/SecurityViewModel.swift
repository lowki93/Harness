import Observation
import SwiftRouting

@MainActor
@Observable
final class SecurityViewModel {
    /// Whether two-factor is on and with how many passkeys; nil until loaded, or when it could not be.
    private(set) var twoFactor: TwoFactorStatus?
    /// The status could not be read: the row says so and the rest of the screen still works.
    private(set) var loadFailed = false

    @ObservationIgnored private let repository: any PasskeyRepository
    @ObservationIgnored private let router: any RouterModel

    init(repository: any PasskeyRepository, router: any RouterModel) {
        self.repository = repository
        self.router = router
    }

    /// The app only shows the status; passkeys are added and removed on the web (D18).
    func load() async {
        do {
            twoFactor = try await repository.twoFactorStatus()
            loadFailed = false
        } catch {
            // A rejected session is ended by the repository and swaps the root; anything else leaves the row unavailable.
            loadFailed = twoFactor == nil
        }
    }

    func showChangeEmail() {
        router.push(AppRoute.changeEmail)
    }

    func showChangePassword() {
        router.push(AppRoute.changePassword)
    }

    func showDevices() {
        router.push(AppRoute.devices)
    }

    func showDeleteUser() {
        router.push(AppRoute.deleteUser)
    }
}
