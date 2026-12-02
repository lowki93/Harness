import SwiftUI

/// Outlined button with a transparent fill, used for secondary actions such as Log out.
struct SecondaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled
    @Environment(\.isFocused) private var isFocused

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.bodyText.weight(.semibold))
            .foregroundStyle(.textPrimary)
            .frame(minHeight: .xxl)
            .overlay(shape.strokeBorder(.borderField, lineWidth: .xs))
            .focusRing(isFocused, cornerRadius: .sm)
            .opacity(opacity(isPressed: configuration.isPressed))
            .contentShape(shape)
    }
}

private extension SecondaryButtonStyle {
    var shape: RoundedRectangle {
        RoundedRectangle(cornerRadius: .sm)
    }

    func opacity(isPressed: Bool) -> Opacity {
        guard isEnabled else { return .sm }
        return isPressed ? .lg : 1
    }
}

extension ButtonStyle where Self == SecondaryButtonStyle {
    static var secondary: SecondaryButtonStyle { SecondaryButtonStyle() }
}
