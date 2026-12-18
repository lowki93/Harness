import Foundation

/// Turns the notification models into the localized lines of the Notifications list and the notification settings.
struct NotificationFormatter {
    let locale: Locale
    let calendar: Calendar
    private let now: @Sendable () -> Date

    init(locale: Locale = .current, calendar: Calendar = .current, now: @escaping @Sendable () -> Date = { Date() }) {
        self.locale = locale
        self.calendar = calendar
        self.now = now
    }

    func title(for kind: NotificationKind) -> String {
        switch kind {
        case .newSignIn: localized("notifications.title.newSignIn")
        case .deviceLoggedOut: localized("notifications.title.deviceLoggedOut")
        }
    }

    /// "{device} signed in to your account." or "{device} was logged out from {actor}.".
    func body(of item: NotificationItem) -> String {
        let device = item.deviceLabel ?? localized("devices.unknown")
        switch (item.kind, item.actorDeviceLabel) {
        case (.newSignIn, _):
            return String(format: localized("notifications.body.signedIn"), locale: locale, device)
        case (.deviceLoggedOut, let actor?):
            return String(format: localized("notifications.body.loggedOutBy"), locale: locale, device, actor)
        case (.deviceLoggedOut, nil):
            return String(format: localized("notifications.body.loggedOut"), locale: locale, device)
        }
    }

    /// The time of day for today, "Yesterday", else the abbreviated date.
    func time(of date: Date) -> String {
        let today = now()
        if calendar.isDate(date, inSameDayAs: today) {
            return date.formatted(Date.FormatStyle(date: .omitted, time: .shortened, locale: locale, calendar: calendar, timeZone: calendar.timeZone))
        }
        if let yesterday = calendar.date(byAdding: .day, value: -1, to: today), calendar.isDate(date, inSameDayAs: yesterday) {
            return localized("notifications.time.yesterday")
        }
        return date.formatted(Date.FormatStyle(locale: locale, calendar: calendar, timeZone: calendar.timeZone).month(.abbreviated).day())
    }

    /// One sentence for the whole row, "Unread" first when it wears the "new" marker (AC31), so it agrees with the dot.
    func accessibilityLabel(of item: NotificationItem, isNew: Bool) -> String {
        [isNew ? localized("notifications.unread") : nil, title(for: item.kind), body(of: item), time(of: item.createdAt)]
            .compactMap { $0 }
            .joined(separator: ", ")
    }

    /// The name of the Notifications tab, with the count when there is one (AC31).
    func tabLabel(unread: Int) -> String {
        guard unread > 0 else { return localized("notifications.tab") }
        return String(localized: LocalizedStringResource("notifications.tab.unread \(unread)", table: "Localizable", locale: locale))
    }

    /// The name of one switch of the matrix, "New sign-in, Email" (AC31).
    func switchLabel(_ kind: NotificationKind, _ channel: NotificationChannel) -> String {
        String(format: localized("notifications.switch"), locale: locale, title(for: kind), channelName(channel))
    }

    func channelName(_ channel: NotificationChannel) -> String {
        switch channel {
        case .email: localized("notifications.channel.email")
        case .push: localized("notifications.channel.push")
        }
    }

    /// The line under a type's two switches.
    func footer(for kind: NotificationKind) -> String {
        switch kind {
        case .newSignIn: localized("notifications.footer.newSignIn")
        case .deviceLoggedOut: localized("notifications.footer.deviceLoggedOut")
        }
    }
}

private extension NotificationFormatter {
    func localized(_ key: String.LocalizationValue) -> String {
        String(localized: LocalizedStringResource(key, table: "Localizable", locale: locale))
    }
}
