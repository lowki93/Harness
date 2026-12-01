import SwiftUI

/// Field look: 48 pt tall, field fill, 8 pt radius, border (danger when invalid, 2 pt accent when focused), dimmed when disabled.
struct HarnessTextFieldStyle: TextFieldStyle {
    var isInvalid = false
    var isFocused = false

    func _body(configuration: TextField<Self._Label>) -> some View {
        configuration.fieldChrome(isInvalid: isInvalid, isFocused: isFocused)
    }
}

extension TextFieldStyle where Self == HarnessTextFieldStyle {
    static var harness: HarnessTextFieldStyle { HarnessTextFieldStyle() }

    static func harness(isInvalid: Bool = false, isFocused: Bool = false) -> HarnessTextFieldStyle {
        HarnessTextFieldStyle(isInvalid: isInvalid, isFocused: isFocused)
    }
}

extension View {
    /// Applies the field container look to any content, such as a field with a trailing button.
    nonisolated func fieldChrome(isInvalid: Bool = false, isFocused: Bool = false) -> some View {
        modifier(FieldChrome(isInvalid: isInvalid, isFocused: isFocused))
    }
}

private struct FieldChrome: ViewModifier {
    let isInvalid: Bool
    let isFocused: Bool
    @Environment(\.isEnabled) private var isEnabled

    func body(content: Content) -> some View {
        content
            .font(Typography.body)
            .foregroundStyle(Color(.textPrimary))
            .padding(.horizontal, Spacing.md)
            .frame(minHeight: ControlSize.field)
            .background(Color(.field), in: shape)
            .overlay(shape.strokeBorder(borderColor, lineWidth: isFocused ? Stroke.focusRing : Stroke.hairline))
            .opacity(isEnabled ? 1 : Fade.disabledField)
    }
}

private extension FieldChrome {
    var borderColor: Color {
        if isInvalid { return Color(.danger) }
        return isFocused ? Color(.accent) : Color(.borderField)
    }

    var shape: RoundedRectangle {
        RoundedRectangle(cornerRadius: Radius.control)
    }
}
