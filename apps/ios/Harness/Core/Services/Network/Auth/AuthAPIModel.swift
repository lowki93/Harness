/// `SessionResponse` of log in and verify.
struct SessionAPIModel: Decodable, Sendable {
    let token: String
    let email: String
}

extension SessionAPIModel: ModelConvertible {
    func toModel() throws -> Session {
        Session(token: token, email: email)
    }
}

/// `VerificationRequiredResponse` of sign up (`201`) and unverified log in (`202`).
struct VerificationRequiredAPIModel: Decodable, Sendable {
    let verificationToken: String
    let email: String
}

extension VerificationRequiredAPIModel: ModelConvertible {
    func toModel() throws -> PendingVerification {
        PendingVerification(email: email, token: verificationToken)
    }
}
