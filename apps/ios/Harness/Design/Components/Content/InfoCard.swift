import SwiftUI

/// Small label and monospaced value, read as one element. The caller sizes it, then draws the card with `.cardBackground()`.
struct InfoCard: View {
    let label: LocalizedStringKey
    let value: String

    var body: some View {
        VStack(alignment: .leading, spacing: .xxs) {
            Text(label)
                .font(.label)
                .foregroundStyle(.textSecondary)
            Text(value)
                .font(.mono)
                .foregroundStyle(.textPrimary)
        }
        .accessibilityElement(children: .combine)
    }
}
