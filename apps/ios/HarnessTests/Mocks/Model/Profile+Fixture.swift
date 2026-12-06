import Foundation
@testable import Harness

extension Profile {
    /// Ada's full profile; pass `nil` to leave a field unset.
    static func fixture(
        email: String = "ada@example.com",
        username: String? = "ada",
        fullName: String? = "Ada Lovelace",
        avatarURL: URL? = URL(string: "https://cdn.example.com/avatars/ada.jpg")
    ) -> Profile {
        Profile(email: email, username: username, fullName: fullName, avatarURL: avatarURL)
    }
}
