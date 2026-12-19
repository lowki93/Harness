import Foundation
import Testing
@testable import Harness

struct NotificationFormatterTests {
    private static var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC")!
        return calendar
    }

    /// Dec 12, 2026 18:00 UTC.
    private static let now = Date(timeIntervalSince1970: 1_797_098_400)

    private static func sut(_ locale: String = "en_US") -> NotificationFormatter {
        NotificationFormatter(locale: Locale(identifier: locale), calendar: calendar, now: { now })
    }

    enum Title {
        @Test(arguments: [(NotificationKind.newSignIn, "New sign-in"), (.deviceLoggedOut, "Device logged out")])
        static func givenKind_whenTitle_thenItsName(kind: NotificationKind, expectedTitle: String) {
            #expect(NotificationFormatterTests.sut().title(for: kind) == expectedTitle)
        }

        @Test static func givenFrench_whenTitle_thenFrench() {
            #expect(NotificationFormatterTests.sut("fr_FR").title(for: .newSignIn) == "Nouvelle connexion")
        }
    }

    enum Body {
        @Test static func givenSignIn_whenBody_thenNamesTheDevice() {
            let item = NotificationItem.fixture(kind: .newSignIn, deviceLabel: "Chrome on macOS")

            #expect(NotificationFormatterTests.sut().body(of: item) == "Chrome on macOS signed in to your account.")
        }

        @Test static func givenSignInWithoutLabel_whenBody_thenUnknownDevice() {
            let item = NotificationItem.fixture(kind: .newSignIn, deviceLabel: nil)

            #expect(NotificationFormatterTests.sut().body(of: item) == "Unknown device signed in to your account.")
        }

        @Test static func givenLoggedOutByAnotherDevice_whenBody_thenNamesBoth() {
            let item = NotificationItem.fixture(kind: .deviceLoggedOut, deviceLabel: "Harness app on Pixel 8", actorDeviceLabel: "Safari on macOS")

            #expect(NotificationFormatterTests.sut().body(of: item) == "Harness app on Pixel 8 was logged out from Safari on macOS.")
        }

        @Test static func givenLoggedOutWithoutActor_whenBody_thenNamesOnlyTheDevice() {
            let item = NotificationItem.fixture(kind: .deviceLoggedOut, deviceLabel: "Harness app on Pixel 8", actorDeviceLabel: nil)

            #expect(NotificationFormatterTests.sut().body(of: item) == "Harness app on Pixel 8 was logged out.")
        }

        @Test static func givenFrenchSignIn_whenBody_thenFrench() {
            let item = NotificationItem.fixture(kind: .newSignIn, deviceLabel: "Chrome on macOS")

            #expect(NotificationFormatterTests.sut("fr_FR").body(of: item) == "Chrome on macOS s’est connecté à votre compte.")
        }
    }

    enum Time {
        @Test static func givenToday_whenTime_thenTimeOfDay() {
            #expect(NotificationFormatterTests.sut().time(of: Date(timeIntervalSince1970: 1_797_084_120)) == "2:02\u{202F}PM")
        }

        @Test static func givenYesterday_whenTime_thenYesterday() {
            #expect(NotificationFormatterTests.sut().time(of: Date(timeIntervalSince1970: 1_797_019_200)) == "Yesterday")
        }

        @Test static func givenEarlier_whenTime_thenAbbreviatedDate() {
            #expect(NotificationFormatterTests.sut().time(of: Date(timeIntervalSince1970: 1_796_810_400)) == "Dec 9")
        }
    }

    enum Accessibility {
        /// AC31: the row reads as one element, "Unread" first when new.
        @Test static func givenUnreadItem_whenLabel_thenStartsWithUnread() {
            let item = NotificationItem.fixture(kind: .newSignIn, deviceLabel: "Chrome on macOS", isRead: false)

            #expect(NotificationFormatterTests.sut().accessibilityLabel(of: item, isNew: true) == "Unread, New sign-in, Chrome on macOS signed in to your account., 2:02\u{202F}PM")
        }

        @Test static func givenReadItem_whenLabel_thenNoUnreadPrefix() {
            let item = NotificationItem.fixture(kind: .newSignIn, deviceLabel: "Chrome on macOS", isRead: true)

            #expect(NotificationFormatterTests.sut().accessibilityLabel(of: item, isNew: false) == "New sign-in, Chrome on macOS signed in to your account., 2:02\u{202F}PM")
        }

        /// A row read in the list but still wearing the "new" dot is announced as unread.
        @Test static func givenReadItemStillNew_whenLabel_thenStartsWithUnread() {
            let item = NotificationItem.fixture(kind: .newSignIn, deviceLabel: "Chrome on macOS", isRead: true)

            #expect(NotificationFormatterTests.sut().accessibilityLabel(of: item, isNew: true) == "Unread, New sign-in, Chrome on macOS signed in to your account., 2:02\u{202F}PM")
        }

        @Test static func givenUnread_whenTabLabel_thenNamesTheCount() {
            #expect(NotificationFormatterTests.sut().tabLabel(unread: 2) == "Notifications, 2 unread")
        }

        @Test static func givenNoUnread_whenTabLabel_thenJustTheName() {
            #expect(NotificationFormatterTests.sut().tabLabel(unread: 0) == "Notifications")
        }

        @Test static func givenKindAndChannel_whenSwitchLabel_thenNamesBoth() {
            let sut = NotificationFormatterTests.sut()

            #expect(sut.switchLabel(.newSignIn, .email) == "New sign-in, Email")
            #expect(sut.switchLabel(.deviceLoggedOut, .push) == "Device logged out, Push")
        }

        @Test static func givenFrench_whenTabLabel_thenFrench() {
            #expect(NotificationFormatterTests.sut("fr_FR").tabLabel(unread: 2) == "Notifications, 2 non lues")
        }
    }
}
