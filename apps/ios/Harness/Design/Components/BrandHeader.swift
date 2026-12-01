import SwiftUI

/// Monogram, title and optional subtitle at the top of an auth screen.
struct BrandHeader: View {
    let title: LocalizedStringKey
    var subtitle: LocalizedStringKey?

    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            Monogram(size: .small)
            Text(title)
                .font(Typography.title)
                .foregroundStyle(Color(.textPrimary))
                .accessibilityAddTraits(.isHeader)
            if let subtitle {
                Text(subtitle)
                    .font(Typography.body)
                    .foregroundStyle(Color(.textSecondary))
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
