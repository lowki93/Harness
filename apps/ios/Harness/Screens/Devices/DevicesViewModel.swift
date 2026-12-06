import Foundation
import Observation

@MainActor
@Observable
final class DevicesViewModel {
    /// This device first, then the others in the order the API sends them (last activity, most recent first).
    private(set) var devices: [Device] = []
    /// The last failure, shown in the banner above the list; the list is kept as it was.
    private(set) var error: AuthError?
    private(set) var isWorking = false
    /// "Logged out of all other devices.", until the next action.
    private(set) var showsOthersLoggedOut = false
    /// The name of the device just logged out ("Logged out {device}."), until the next action.
    private(set) var loggedOutDevice: String?
    /// Drives the system alert of "Log out of all other devices".
    var isConfirmingLogOutOthers = false

    var thisDevice: Device? { devices.first(where: \.isCurrent) }
    var otherDevices: [Device] { devices.filter { !$0.isCurrent } }
    var hasOtherDevices: Bool { devices.contains { !$0.isCurrent } }

    @ObservationIgnored private let repository: any UserRepository
    @ObservationIgnored private let formatter: DeviceFormatter

    init(repository: any UserRepository, formatter: DeviceFormatter = DeviceFormatter()) {
        self.repository = repository
        self.formatter = formatter
    }

    func load() async {
        do {
            let loaded = try await repository.devices()
            devices = loaded.filter(\.isCurrent) + loaded.filter { !$0.isCurrent }
            error = nil
        } catch {
            show(error)
        }
    }

    /// No password and no dialog; the list reloads so the row goes.
    func logOut(_ device: Device) async {
        guard !isWorking else { return }
        isWorking = true
        defer { isWorking = false }
        showsOthersLoggedOut = false
        loggedOutDevice = nil
        do {
            try await repository.logOutDevice(id: device.id)
        } catch {
            show(error)
            return
        }
        await load()
        if error == nil { loggedOutDevice = formatter.name(of: device) }
    }

    func requestLogOutOthers() {
        isConfirmingLogOutOthers = true
    }

    func cancelLogOutOthers() {
        isConfirmingLogOutOthers = false
    }

    func confirmLogOutOthers() async {
        isConfirmingLogOutOthers = false
        guard !isWorking else { return }
        isWorking = true
        defer { isWorking = false }
        showsOthersLoggedOut = false
        loggedOutDevice = nil
        do {
            try await repository.logOutOtherDevices()
        } catch {
            show(error)
            return
        }
        await load()
        showsOthersLoggedOut = error == nil
    }
}

private extension DevicesViewModel {
    func show(_ error: AuthError) {
        switch error {
        // The repository ended the session: the session state swaps the root, nothing to show here.
        case .sessionExpired, .signedOut: break
        default: self.error = error
        }
    }
}
