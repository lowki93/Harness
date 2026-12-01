import SwiftUI

/// Helper text under a field, such as the password length rule.
struct FieldHint: View {
    let text: LocalizedStringKey

    var body: some View {
        Text(text)
            .font(Typography.label)
            .foregroundStyle(Color(.textMuted))
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}
