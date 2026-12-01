import SwiftUI

/// Visible label above a field. The field keeps its own accessibility label, so VoiceOver reads the title once.
struct LabeledField<Content: View>: View {
    let title: LocalizedStringKey
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.xs) {
            Text(title)
                .font(Typography.label)
                .foregroundStyle(Color(.textSecondary))
                .accessibilityHidden(true)
            content
        }
    }
}
