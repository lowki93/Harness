import SwiftUI

/// Helper text under a field, such as the password length rule.
struct FieldHint: View {
    let text: LocalizedStringKey

    var body: some View {
        Text(text)
            .font(.label)
            .foregroundStyle(.textMuted)
    }
}
