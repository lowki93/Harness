import SwiftUI

/// Card with a small label and a monospaced value, read as one element.
struct InfoCard: View {
    let label: LocalizedStringKey
    let value: String

    var body: some View {
        HStack(spacing: .xxs) {
            VStack(alignment: .leading, spacing: .xxs) {
                Text(label)
                    .font(.label)
                    .foregroundStyle(.textSecondary)
                Text(value)
                    .font(.mono)
                    .foregroundStyle(.textPrimary)
            }
            Spacer(minLength: 0)
        }
        .padding(.md)
        .background(.surface, in: RoundedRectangle(cornerRadius: Radius.card))
        .overlay(RoundedRectangle(cornerRadius: Radius.card).strokeBorder(.border, lineWidth: Stroke.hairline))
        .accessibilityElement(children: .combine)
    }
}
