/// `SessionResponse` of sign up and log in.
struct SessionAPIModel: Decodable, Sendable {
    let token: String
    let email: String
}

extension SessionAPIModel: ModelConvertible {
    func toModel() throws -> Session {
        Session(token: token, email: email)
    }
}

/// `MeResponse` of `GET /v1/users/me`.
struct MeAPIModel: Decodable, Sendable {
    let email: String
}

extension MeAPIModel: ModelConvertible {
    func toModel() throws -> User {
        User(email: email)
    }
}
