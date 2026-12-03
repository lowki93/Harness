import Foundation

/// The 6-digit code from the verification email: exactly six ASCII digits, the same rule as the API.
struct VerificationCode: Sendable, Hashable {
    static let length = 6

    let rawValue: String

    init?(_ input: String) {
        guard input.count == Self.length, input.allSatisfy(Self.isDigit) else { return nil }
        self.rawValue = input
    }

    /// What typing or pasting leaves in the code field: digits only, at most `length` of them.
    static func sanitized(_ input: String) -> String {
        String(input.filter(isDigit).prefix(length))
    }

    private static func isDigit(_ character: Character) -> Bool {
        character.isASCII && character.isNumber
    }
}

/// A code is secret-like: it never prints, so a log or a debugger cannot leak it.
extension VerificationCode: CustomStringConvertible, CustomDebugStringConvertible {
    var description: String { "VerificationCode(redacted)" }
    var debugDescription: String { description }
}
