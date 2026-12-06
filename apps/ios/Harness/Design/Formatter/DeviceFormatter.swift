import Foundation

/// Turns a `Device` into the localized lines of a Devices row, at day precision (last use is written once a day).
struct DeviceFormatter {
    let locale: Locale
    let calendar: Calendar
    private let now: @Sendable () -> Date

    init(locale: Locale = .current, calendar: Calendar = .current, now: @escaping @Sendable () -> Date = { Date() }) {
        self.locale = locale
        self.calendar = calendar
        self.now = now
    }

    func name(of device: Device) -> String {
        device.label ?? localized("devices.unknown")
    }

    func signedIn(_ device: Device) -> String {
        String(format: localized("devices.signedIn"), locale: locale, day(device.signedInAt))
    }

    /// "Active today" when the last use is today, else "Last active {date}".
    func activity(_ device: Device) -> String {
        if calendar.isDate(device.lastActiveAt, inSameDayAs: now()) {
            return localized("devices.activeToday")
        }
        return String(format: localized("devices.lastActive"), locale: locale, day(device.lastActiveAt))
    }

    /// The text of the Log out button for VoiceOver: it names its row.
    func logOutLabel(of device: Device) -> String {
        String(format: localized("devices.logOutDevice"), locale: locale, name(of: device))
    }

    /// "Logged out {device}." once a single log out succeeded.
    func loggedOut(_ device: Device) -> String {
        String(format: localized("devices.loggedOutDevice"), locale: locale, name(of: device))
    }

    /// One sentence for the whole row.
    func accessibilityLabel(of device: Device) -> String {
        [name(of: device), device.isCurrent ? localized("devices.thisDevice") : nil, signedIn(device), activity(device)]
            .compactMap { $0 }
            .joined(separator: ", ")
    }
}

private extension DeviceFormatter {
    func day(_ date: Date) -> String {
        date.formatted(Date.FormatStyle(date: .abbreviated, time: .omitted, locale: locale, calendar: calendar, timeZone: calendar.timeZone))
    }

    func localized(_ key: String.LocalizationValue) -> String {
        String(localized: LocalizedStringResource(key, table: "Localizable", locale: locale))
    }
}
