import SwiftUI

/// Outlined button on the surface colour, used for secondary actions such as Log out.
struct SecondaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled
    @Environment(\.isFocused) private var isFocused

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.bodyText.weight(.semibold))
            .foregroundStyle(.textPrimary)
            .frame(minHeight: ControlSize.secondaryButton)
            .background(.surface, in: shape)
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
        return isPressed ? 0.7 : 1
    }
}

extension ButtonStyle where Self == SecondaryButtonStyle {
    static var secondary: SecondaryButtonStyle { SecondaryButtonStyle() }
}
