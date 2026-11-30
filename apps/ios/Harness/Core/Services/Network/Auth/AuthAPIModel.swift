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
