import SwiftUI

/// Masked password field with a show/hide toggle.
struct PasswordField: View {
    let title: LocalizedStringKey
    @Binding var text: String
    let contentType: UITextContentType
    var submitLabel: SubmitLabel = .done
    @State private var isRevealed = false

    var body: some View {
        HStack {
            Group {
                if isRevealed {
                    TextField(title, text: $text)
                } else {
                    SecureField(title, text: $text)
                }
            }
            .textContentType(contentType)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .submitLabel(submitLabel)

            Button(isRevealed ? LocalizedStringKey("Hide password") : LocalizedStringKey("Show password"), systemImage: isRevealed ? "eye.slash" : "eye") {
                isRevealed.toggle()
            }
            .labelStyle(.iconOnly)
            .buttonStyle(.borderless)
        }
    }
}
