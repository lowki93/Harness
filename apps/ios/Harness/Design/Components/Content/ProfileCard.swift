import SwiftUI

/// Avatar, then full name, @username and email; only what exists is shown, the email always.
/// The caller sizes it, then draws the card with `.cardBackground()`.
struct ProfileCard: View {
    let profile: Profile

    var body: some View {
        HStack(spacing: .md) {
            Avatar(initials: profile.initials, url: profile.avatarURL, size: .codeBox)
            VStack(alignment: .leading, spacing: .xxs) {
                if let fullName = profile.fullName {
                    Text(fullName)
                        .font(.headlineStrong)
                        .foregroundStyle(.textPrimary)
                }
                if let username = profile.username {
                    Text(verbatim: "@\(username)")
                        .font(.label)
                        .foregroundStyle(.textSecondary)
                }
                Text(profile.email)
                    .font(.mono)
                    .foregroundStyle(.textPrimary)
            }
        }
        .accessibilityElement(children: .combine)
    }
}
