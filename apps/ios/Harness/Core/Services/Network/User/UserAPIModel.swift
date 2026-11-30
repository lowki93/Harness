/// `MeResponse` of `GET /v1/users/me`.
struct UserAPIModel: Decodable, Sendable {
    let email: String
}

extension UserAPIModel: ModelConvertible {
    func toModel() throws -> User {
        User(email: email)
    }
}
