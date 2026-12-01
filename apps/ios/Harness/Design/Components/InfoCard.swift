import SwiftUI

/// Card with a small label and a monospaced value, read as one element.
struct InfoCard: View {
    let label: LocalizedStringKey
    let value: String

    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.xxs) {
            Text(label)
                .font(Typography.label)
                .foregroundStyle(Color(.textSecondary))
            Text(value)
                .font(Typography.mono)
                .foregroundStyle(Color(.textPrimary))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(Spacing.md)
        .background(Color(.surface), in: RoundedRectangle(cornerRadius: Radius.card))
        .overlay(RoundedRectangle(cornerRadius: Radius.card).strokeBorder(Color(.border), lineWidth: Stroke.hairline))
        .accessibilityElement(children: .combine)
    }
}
