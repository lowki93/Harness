import SwiftUI

/// One-time code entry: six single-digit boxes over one real text field.
/// The field is what VoiceOver, the keyboard and one-time-code autofill talk to, so it takes a whole pasted or autofilled code;
/// the boxes only draw it and are hidden from assistive technology. The caller sizes the row (boxes are fixed at 48 x 56).
struct CodeField: View {
    /// Accessibility name of the field: the boxes have no visible label.
    let title: LocalizedStringKey
    @Binding var text: String
    var isInvalid = false
    @FocusState private var isFocused: Bool
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        HStack(spacing: .xs) {
            ForEach(0..<VerificationCode.length, id: \.self) { index in
                box(at: index)
            }
        }
        .accessibilityHidden(true)
        .overlay {
            // Invisible but real: it keeps focus, autofill, paste and the accessible name.
            // Empty prompt: the title stays the accessible name without drawing a placeholder over the boxes.
            TextField(text: $text, prompt: Text(verbatim: "")) { Text(title) }
                .textContentType(.oneTimeCode)
                .keyboardType(.numberPad)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .foregroundStyle(.clear)
                .tint(.clear)
                .focused($isFocused)
        }
        .opacity(isEnabled ? 1 : .md)
        .onAppear { isFocused = true }
    }
}

private extension CodeField {
    var digits: [Character] { Array(text) }

    func box(at index: Int) -> some View {
        let isActive = isFocused && !isInvalid && index == digits.count
        return ZStack {
            if index < digits.count {
                Text(String(digits[index]))
                    .font(.code)
                    .foregroundStyle(.textPrimary)
            } else if isActive {
                Rectangle()
                    .fill(.accent)
                    .frame(width: Stroke.md.value, height: Size.sm.value)
            }
        }
        .frame(width: .xl, height: .codeBox)
        .background(.field, in: shape)
        .overlay(shape.strokeBorder(borderColor(isActive: isActive), lineWidth: lineWidth(isActive: isActive)))
    }

    func borderColor(isActive: Bool) -> Color {
        if isInvalid { return .danger }
        return isActive ? .accent : .borderField
    }

    func lineWidth(isActive: Bool) -> Stroke {
        if isInvalid { return .sm }
        return isActive ? .md : .xs
    }

    var shape: RoundedRectangle {
        RoundedRectangle(cornerRadius: .sm)
    }
}
