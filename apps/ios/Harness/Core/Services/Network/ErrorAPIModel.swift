/// Error body returned by the API on non-2xx answers.
struct ErrorAPIModel: Decodable, Sendable {
    let code: String
}
