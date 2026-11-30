/// A server session: the bearer token and the email it belongs to.
struct Session: Sendable, Hashable {
    let token: String
    let email: String
}
