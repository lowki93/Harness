@testable import Harness

extension Email {
    /// A known-valid email for tests that are not about validation.
    static func fixture(_ input: String = "a@b.co") -> Email {
        guard let email = Email(input) else { preconditionFailure("Invalid email fixture: \(input)") }
        return email
    }
}

extension Password {
    /// A known-valid password for tests that are not about validation (log-in rule: any 1...128).
    static func fixture(_ input: String = "secret123") -> Password {
        guard let password = Password(existing: input) else { preconditionFailure("Invalid password fixture: \(input)") }
        return password
    }
}
