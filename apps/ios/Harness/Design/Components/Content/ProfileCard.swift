import SwiftUI

/// Avatar, then full name, @username and email; only what exists is shown, the email always.
/// While `isLoading`, a static placeholder (circle and bars, no animation) stands in for the avatar and the names,
/// and the email stays; VoiceOver reads "Loading profile".
/// The caller sizes it, then draws the card with `.cardBackground()`.
struct ProfileCard: View {
    let profile: Profile
    var isLoading = false

    var body: some View {
        if isLoading {
            loadingCard
        } else {
            card
        }
    }
}

private extension ProfileCard {
    var loadingCard: some View {
        HStack(spacing: .md) {
            Placeholder(shape: .circle)
                .frame(width: .xxxl, height: .xxxl)
            VStack(alignment: .leading, spacing: .xxs) {
                Placeholder(shape: .bar)
                    .frame(height: Size.xxs.value)
                Placeholder(shape: .bar)
                    .frame(height: Size.xxxs.value)
                    .frame(maxWidth: Size.xxxxl.value, alignment: .leading)
                Text(profile.email)
                    .font(.mono)
                    .foregroundStyle(.textPrimary)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Loading profile")
    }

    var card: some View {
        HStack(spacing: .md) {
            Avatar(initials: profile.initials, url: profile.avatarURL, size: .xxxl)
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
