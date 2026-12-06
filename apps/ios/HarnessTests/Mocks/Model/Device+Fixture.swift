import Foundation
@testable import Harness

extension Device {
    static func fixture(
        id: String = "device-1",
        label: String? = "Chrome on macOS",
        signedInAt: Date = Date(timeIntervalSince1970: 1_790_000_000),
        lastActiveAt: Date = Date(timeIntervalSince1970: 1_790_100_000),
        isCurrent: Bool = false
    ) -> Device {
        Device(id: id, label: label, signedInAt: signedInAt, lastActiveAt: lastActiveAt, isCurrent: isCurrent)
    }
}
