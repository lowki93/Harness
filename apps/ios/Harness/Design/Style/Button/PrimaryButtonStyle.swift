import SwiftUI

/// Filled accent button, 52 pt tall; dims when pressed and when disabled.
struct PrimaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled
    @Environment(\.isFocused) private var isFocused

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.bodyText.weight(.semibold))
            .foregroundStyle(.onAccent)
            .frame(minHeight: Size.button)
            .tint(.onAccent)
            .background(.accent, in: RoundedRectangle(cornerRadius: Radius.control))
            .focusRing(isFocused, cornerRadius: Radius.control)
            .opacity(opacity(isPressed: configuration.isPressed))
            .contentShape(RoundedRectangle(cornerRadius: Radius.control))
    }
}

private extension PrimaryButtonStyle {
    func opacity(isPressed: Bool) -> Double {
        guard isEnabled else { return Opacity.disabledButton }
        return isPressed ? Opacity.pressedButton : 1
    }
}

extension ButtonStyle where Self == PrimaryButtonStyle {
    static var primary: PrimaryButtonStyle { PrimaryButtonStyle() }
}
