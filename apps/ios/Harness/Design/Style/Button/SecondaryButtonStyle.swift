import SwiftUI

/// Outlined button with a transparent fill, used for secondary actions such as Log out.
struct SecondaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled
    @Environment(\.isFocused) private var isFocused

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.bodyText.weight(.semibold))
            .foregroundStyle(.textPrimary)
            .frame(minHeight: Size.button)
            .overlay(shape.strokeBorder(.borderField, lineWidth: Stroke.hairline))
            .focusRing(isFocused, cornerRadius: Radius.control)
            .opacity(opacity(isPressed: configuration.isPressed))
            .contentShape(shape)
    }
}

private extension SecondaryButtonStyle {
    var shape: RoundedRectangle {
        RoundedRectangle(cornerRadius: Radius.control)
    }

    func opacity(isPressed: Bool) -> Double {
        guard isEnabled else { return Opacity.disabledButton }
        return isPressed ? Opacity.pressedButton : 1
    }
}

extension ButtonStyle where Self == SecondaryButtonStyle {
    static var secondary: SecondaryButtonStyle { SecondaryButtonStyle() }
}
