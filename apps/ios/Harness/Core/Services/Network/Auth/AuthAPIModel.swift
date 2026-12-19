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

/// `PasswordResetResponse` of the request route (`202`, for every valid email): the token that binds the confirm call to this request.
struct PasswordResetAPIModel: Decodable, Sendable {
    let resetToken: String
}

extension PasswordResetAPIModel: ModelConvertible {
    func toModel() throws -> String {
        resetToken
    }
}

/// `SecondFactorRequiredResponse` of log in for a user with passkeys (`202`).
struct SecondFactorRequiredAPIModel: Decodable, Sendable {
    let secondFactorToken: String
}

extension SecondFactorRequiredAPIModel: ModelConvertible {
    func toModel() throws -> PendingSecondFactor {
        PendingSecondFactor(token: secondFactorToken)
    }
}
