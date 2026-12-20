import Foundation
import Testing
@testable import Harness

struct SessionAPIModelTests {
    @Test func givenSessionsFixture_whenToModel_thenDevicesKeepLabelDatesAndCurrent() throws {
        let dto = try JSONDecoder().decode(SessionsResponseAPIModel.self, from: Fixture.data("sessions"))

        let devices = try dto.toModel()

        #expect(devices == [
            Device(
                id: "7b1f6c1e-3f4a-4a54-9c1e-0d2a6b1f0001",
                label: "Harness app on iPhone",
                signedInAt: Date(timeIntervalSince1970: 1_795_858_200),
                lastActiveAt: Date(timeIntervalSince1970: 1_796_544_000),
                isCurrent: true
            ),
            Device(
                id: "7b1f6c1e-3f4a-4a54-9c1e-0d2a6b1f0002",
                label: nil,
                signedInAt: Date(timeIntervalSince1970: 1_794_477_600),
                lastActiveAt: Date(timeIntervalSince1970: 1_794_650_400),
                isCurrent: false
            ),
        ])
    }

    @Test func givenMalformedDate_whenToModel_thenThrows() throws {
        let body = Data(#"{"sessions":[{"id":"a","label":null,"signedInAt":"yesterday","lastActiveAt":"2026-11-14T10:00:00Z","current":false}]}"#.utf8)
        let dto = try JSONDecoder().decode(SessionsResponseAPIModel.self, from: body)

        #expect(throws: (any Error).self) { try dto.toModel() }
    }
}
