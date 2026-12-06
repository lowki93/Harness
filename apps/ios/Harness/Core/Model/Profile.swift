import Foundation

/// What the API knows about the signed-in user: the email, and the optional username, full name and photo.
struct Profile: Sendable, Hashable {
    let email: String
    let username: String?
    let fullName: String?
    let avatarURL: URL?

    init(email: String, username: String? = nil, fullName: String? = nil, avatarURL: URL? = nil) {
        self.email = email
        self.username = username
        self.fullName = fullName
        self.avatarURL = avatarURL
    }

    /// Letters of the avatar without a photo: first letters of the first two words of the full name,
    /// else the first letter of the username, else of the email, uppercased (D9).
    var initials: String {
        if let fullName {
            let letters = fullName.split(whereSeparator: \.isWhitespace).prefix(2).compactMap(\.first)
            if !letters.isEmpty { return String(letters).uppercased() }
        }
        if let letter = username?.first { return String(letter).uppercased() }
        return email.first.map { String($0).uppercased() } ?? ""
    }
}
