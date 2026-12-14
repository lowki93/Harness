import Observation

@MainActor
@Observable
final class NotificationSettingsViewModel {
    /// Every switch is on until the saved matrix is read (AC15).
    private(set) var settings = NotificationSettings(newSignIn: .allOn, deviceLoggedOut: .allOn)
    /// The saved matrix was read: before that the switches are disabled, so a flip never overwrites a matrix that was not seen.
    private(set) var isLoaded = false
    /// The first read has not ended yet (success or error): the screen shows a placeholder instead of the switches.
    private(set) var isLoading = true
    /// A save is running: the switches are locked, so saves never overlap and the screen never shows a value the server does not hold (AC16, AC17).
    private(set) var isSaving = false
    /// The last failure, shown above the switches.
    private(set) var error: AuthError?

    /// The last matrix the server holds: a failed save puts the screen back to it.
    @ObservationIgnored private var saved = NotificationSettings(newSignIn: .allOn, deviceLoggedOut: .allOn)
    @ObservationIgnored private let repository: any NotificationRepository

    init(repository: any NotificationRepository) {
        self.repository = repository
    }

    func isOn(_ kind: NotificationKind, _ channel: NotificationChannel) -> Bool {
        settings[kind][channel]
    }

    func load() async {
        defer { isLoading = false }
        do {
            saved = try await repository.settings()
            settings = saved
            isLoaded = true
            error = nil
        } catch {
            show(error)
        }
    }

    /// Saves at once, with no save button (AC16). A flip while a save runs is refused. On success the saved matrix the server returns is shown; on failure the last saved matrix comes back and an error shows (AC17).
    func set(_ kind: NotificationKind, _ channel: NotificationChannel, to isOn: Bool) async {
        guard !isSaving, settings[kind][channel] != isOn else { return }
        isSaving = true
        defer { isSaving = false }
        settings[kind][channel] = isOn
        do {
            saved = try await repository.updateSettings(settings)
            settings = saved
            error = nil
        } catch {
            settings = saved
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
