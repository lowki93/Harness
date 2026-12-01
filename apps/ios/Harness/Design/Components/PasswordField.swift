import SwiftUI

/// Masked password field with a show/hide toggle, in the design system field look.
struct PasswordField: View {
    let title: LocalizedStringKey
    @Binding var text: String
    let contentType: UITextContentType
    var submitLabel: SubmitLabel = .done
    var isInvalid = false
    var isFocused = false
    @State private var isRevealed = false

    var body: some View {
        HStack(spacing: Spacing.xs) {
            Group {
                if isRevealed {
                    TextField(title, text: $text, prompt: Text(verbatim: ""))
                } else {
                    SecureField(title, text: $text, prompt: Text(verbatim: ""))
                }
            }
            .textFieldStyle(.plain)
            .textContentType(contentType)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .submitLabel(submitLabel)

            Button(isRevealed ? LocalizedStringKey("Hide password") : LocalizedStringKey("Show password"), systemImage: isRevealed ? "eye.slash" : "eye") {
                isRevealed.toggle()
            }
            .labelStyle(.iconOnly)
            .buttonStyle(.borderless)
            .foregroundStyle(Color(.textSecondary))
            .frame(minWidth: ControlSize.minimumTarget, minHeight: ControlSize.minimumTarget)
        }
        .fieldChrome(isInvalid: isInvalid, isFocused: isFocused)
    }
}
