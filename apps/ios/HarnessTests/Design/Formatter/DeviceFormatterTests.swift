import Foundation
import Testing
@testable import Harness

struct DeviceFormatterTests {
    private static var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC")!
        return calendar
    }

    /// Dec 6, 2026 12:00 UTC.
    private static let now = Date(timeIntervalSince1970: 1_796_558_400)

    private static func sut(_ locale: String = "en_US") -> DeviceFormatter {
        DeviceFormatter(locale: Locale(identifier: locale), calendar: calendar, now: { now })
    }

    @Test func givenNilLabel_whenName_thenUnknownDevice() {
        #expect(Self.sut().name(of: .fixture(label: nil)) == "Unknown device")
    }

    @Test func givenLabel_whenName_thenTheLabel() {
        #expect(Self.sut().name(of: .fixture(label: "Chrome on macOS")) == "Chrome on macOS")
    }

    @Test func givenNilLabelInFrench_whenName_thenAppareilInconnu() {
        #expect(Self.sut("fr_FR").name(of: .fixture(label: nil)) == "Appareil inconnu")
    }

    @Test func givenNilLabel_whenLoggedOut_thenLoggedOutUnknownDevice() {
        #expect(Self.sut().loggedOut(.fixture(label: nil)) == "Logged out Unknown device.")
    }

    @Test func givenLabel_whenLoggedOut_thenLoggedOutTheLabel() {
        #expect(Self.sut().loggedOut(.fixture(label: "Chrome on macOS")) == "Logged out Chrome on macOS.")
    }

    @Test func givenDate_whenSignedIn_thenDayPrecision() {
        // Nov 28, 2026 09:30 UTC
        let device = Device.fixture(signedInAt: Date(timeIntervalSince1970: 1_795_858_200))

        #expect(Self.sut().signedIn(device) == "Signed in Nov 28, 2026")
    }

    @Test func givenFrenchLocale_whenSignedIn_thenFrenchText() {
        let device = Device.fixture(signedInAt: Date(timeIntervalSince1970: 1_795_858_200))

        #expect(Self.sut("fr_FR").signedIn(device) == "Connecté le 28 nov. 2026")
    }

    @Test func givenActivityToday_whenActivity_thenActiveToday() {
        // Dec 6, 2026 00:30 UTC: earlier the same day.
        let device = Device.fixture(lastActiveAt: Date(timeIntervalSince1970: 1_796_517_000))

        #expect(Self.sut().activity(device) == "Active today")
    }

    @Test func givenActivityBeforeToday_whenActivity_thenLastActiveDate() {
        // Dec 5, 2026 23:59 UTC
        let device = Device.fixture(lastActiveAt: Date(timeIntervalSince1970: 1_796_515_140))

        #expect(Self.sut().activity(device) == "Last active Dec 5, 2026")
    }

    @Test func givenFrenchLocale_whenActivityToday_thenActifAujourdhui() {
        let device = Device.fixture(lastActiveAt: Self.now)

        #expect(Self.sut("fr_FR").activity(device) == "Actif aujourd’hui")
    }
}
