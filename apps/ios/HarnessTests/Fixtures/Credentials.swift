@testable import Harness

extension Email {
    /// A known-valid email for tests that are not about validation.
    static func fixture(_ input: String = "a@b.co") -> Email {
        guard let email = Email(input) else { preconditionFailure("Invalid email fixture: \(input)") }
        return email
    }
}

extension Password {
    /// A known-valid new password for tests that are not about validation (the sign-up rule).
    static func fixture(_ input: String = "secret123") -> Password {
        guard let password = Password(new: input) else { preconditionFailure("Invalid password fixture: \(input)") }
        return password
    }
}
