import SwiftUI

/// One notification: a glyph tile, an unread dot before the title, the title, the body and the time.
/// Reads as one element with the caller's label (which starts with "Unread" when new). Not interactive in v1.
/// The caller sizes it, then draws the card.
struct NotificationRow: View {
    let kind: NotificationKind
    let title: String
    let message: String
    let time: String
    let isUnread: Bool
    let accessibilityLabel: String

    var body: some View {
        HStack(alignment: .top, spacing: .sm) {
            Image(systemName: symbol)
                .font(.bodyText)
                .foregroundStyle(tint)
                .frame(width: .md, height: .md)
                .background(.field, in: RoundedRectangle(cornerRadius: .sm))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: .xxs) {
                HStack(spacing: .xs) {
                    if isUnread {
                        Circle()
                            .fill(.accent)
                            .frame(width: .xxxs, height: .xxxs)
                            .accessibilityHidden(true)
                    }
                    Text(title)
                        .font(.headlineStrong)
                        .foregroundStyle(.textPrimary)
                    Spacer(minLength: Spacing.xs.value)
                    Text(time)
                        .font(.label)
                        .foregroundStyle(.textMuted)
                }
                Text(message)
                    .font(.label)
                    .foregroundStyle(.textSecondary)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(accessibilityLabel)
    }
}

private extension NotificationRow {
    var symbol: String {
        switch kind {
        case .newSignIn: "rectangle.portrait.and.arrow.forward"
        case .deviceLoggedOut: "rectangle.portrait.and.arrow.right"
        }
    }

    var tint: Color {
        switch kind {
        case .newSignIn: .accent
        case .deviceLoggedOut: .danger
        }
    }
}
