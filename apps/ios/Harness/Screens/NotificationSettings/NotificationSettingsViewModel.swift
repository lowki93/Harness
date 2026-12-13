import Observation

@MainActor
@Observable
final class NotificationSettingsViewModel {
    /// Every switch is on until the saved matrix is read (AC15).
    private(set) var settings = NotificationSettings(newSignIn: .allOn, deviceLoggedOut: .allOn)
    /// The saved matrix was read: before that the switches are disabled, so a flip never overwrites a matrix that was not seen.
    private(set) var isLoaded = false
    /// The last failure, shown above the switches.
    private(set) var error: AuthError?

    @ObservationIgnored private let repository: any NotificationRepository

    init(repository: any NotificationRepository) {
        self.repository = repository
    }

    func isOn(_ kind: NotificationKind, _ channel: NotificationChannel) -> Bool {
        settings[kind][channel]
    }

    func load() async {
        do {
            settings = try await repository.settings()
            isLoaded = true
            error = nil
        } catch {
            show(error)
        }
    }

    /// Saves at once, with no save button (AC16). On failure only that switch goes back, and an error shows (AC17).
    func set(_ kind: NotificationKind, _ channel: NotificationChannel, to isOn: Bool) async {
        let previous = settings[kind][channel]
        guard previous != isOn else { return }
        settings[kind][channel] = isOn
        do {
            _ = try await repository.updateSettings(settings)
            error = nil
        } catch {
            settings[kind][channel] = previous
            show(error)
        }
    }
}

private extension NotificationSettingsViewModel {
    func show(_ error: AuthError) {
        switch error {
        // The repository ended the session: the session state swaps the root, nothing to show here.
        case .sessionExpired, .signedOut: break
        default: self.error = error
        }
    }
}
