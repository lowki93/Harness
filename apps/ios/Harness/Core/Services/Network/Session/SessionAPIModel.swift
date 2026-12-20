import Foundation

/// `SessionListResponse` of `GET /v1/sessions`: current device first.
struct SessionsResponseAPIModel: Decodable, Sendable {
    let sessions: [DeviceAPIModel]
}

extension SessionsResponseAPIModel: ModelConvertible {
    func toModel() throws -> [Device] {
        try sessions.toDomainModel(.allElements)
    }
}

/// One `SessionSummary`. Dates stay text here: the API sends ISO 8601, with or without fractional seconds.
struct DeviceAPIModel: Decodable, Sendable {
    let id: String
    let label: String?
    let signedInAt: String
    let lastActiveAt: String
    let current: Bool
}

extension DeviceAPIModel: ModelConvertible {
    func toModel() throws -> Device {
        Device(id: id, label: label, signedInAt: try Self.date(signedInAt), lastActiveAt: try Self.date(lastActiveAt), isCurrent: current)
    }
}

private extension DeviceAPIModel {
    static func date(_ text: String) throws -> Date {
        if let date = try? Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(text) { return date }
        return try Date.ISO8601FormatStyle().parse(text)
    }
}
