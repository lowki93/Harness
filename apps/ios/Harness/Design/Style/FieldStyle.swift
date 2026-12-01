import SwiftUI

/// Field look: 48 pt tall, field fill, 8 pt radius, border (danger when invalid), dimmed when disabled.
struct HarnessTextFieldStyle: TextFieldStyle {
    var isInvalid = false

    func _body(configuration: TextField<Self._Label>) -> some View {
        configuration.fieldChrome(isInvalid: isInvalid)
    }
}

extension TextFieldStyle where Self == HarnessTextFieldStyle {
    static var harness: HarnessTextFieldStyle { HarnessTextFieldStyle() }

    static func harness(isInvalid: Bool) -> HarnessTextFieldStyle {
        HarnessTextFieldStyle(isInvalid: isInvalid)
    }
}

extension View {
    /// Applies the field container look to any content, such as a field with a trailing button.
    nonisolated func fieldChrome(isInvalid: Bool = false) -> some View {
        modifier(FieldChrome(isInvalid: isInvalid))
    }
}

private struct FieldChrome: ViewModifier {
    let isInvalid: Bool
    @Environment(\.isEnabled) private var isEnabled

    func body(content: Content) -> some View {
        content
            .font(Typography.body)
            .foregroundStyle(Color(.textPrimary))
            .padding(.horizontal, Spacing.md)
            .frame(minHeight: ControlSize.field)
            .background(Color(.field), in: shape)
            .overlay(shape.strokeBorder(isInvalid ? Color(.danger) : Color(.borderField), lineWidth: 1))
            .opacity(isEnabled ? 1 : 0.5)
    }
}

private extension FieldChrome {
    var shape: RoundedRectangle {
        RoundedRectangle(cornerRadius: Radius.control)
    }
}
