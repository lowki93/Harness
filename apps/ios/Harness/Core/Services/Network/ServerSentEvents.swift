import Foundation

/// One server-sent event: its `event:` name (`message` when the stream gave none) and its `data:` line.
struct ServerSentEvent: Sendable, Equatable {
    let name: String
    let data: String
}

/// Reads a server-sent event stream one line at a time.
///
/// `URLSession.AsyncBytes.lines` drops empty lines, so the blank line that ends an event never arrives:
/// an event is complete on its `data:` line. The API sends single-line data, so multi-line data is not supported.
/// Comments (`: ping`) and unknown fields are ignored.
struct ServerSentEventParser: Sendable {
    private var pendingName: String?

    /// The event a `data:` line completes; `nil` for any other line.
    mutating func feed(_ line: String) -> ServerSentEvent? {
        if let name = Self.value(of: "event", in: line) {
            pendingName = name
            return nil
        }
        if let data = Self.value(of: "data", in: line) {
            defer { pendingName = nil }
            return ServerSentEvent(name: pendingName ?? "message", data: data)
        }
        return nil
    }
}

private extension ServerSentEventParser {
    /// The text after `field:`, without the one optional space.
    static func value(of field: String, in line: String) -> String? {
        let prefix = "\(field):"
        guard line.hasPrefix(prefix) else { return nil }
        let value = line.dropFirst(prefix.count)
        return String(value.first == " " ? value.dropFirst() : value)
    }
}
