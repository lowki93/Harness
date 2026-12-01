import SwiftUI

/// Filled accent button, 52 pt tall; dims when pressed and when disabled.
struct PrimaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Typography.body.weight(.semibold))
            .foregroundStyle(Color(.onAccent))
            .frame(maxWidth: .infinity, minHeight: ControlSize.primaryButton)
            .background(Color(.accent), in: RoundedRectangle(cornerRadius: Radius.control))
            .opacity(opacity(isPressed: configuration.isPressed))
            .contentShape(RoundedRectangle(cornerRadius: Radius.control))
    }
}

private extension PrimaryButtonStyle {
    func opacity(isPressed: Bool) -> Double {
        guard isEnabled else { return 0.4 }
        return isPressed ? 0.85 : 1
    }
}

/// Outlined button on the surface colour, used for secondary actions such as Log out.
struct SecondaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Typography.body.weight(.semibold))
            .foregroundStyle(Color(.textPrimary))
            .frame(maxWidth: .infinity, minHeight: ControlSize.secondaryButton)
            .background(Color(.surface), in: shape)
            .overlay(shape.strokeBorder(Color(.borderField), lineWidth: 1))
            .opacity(opacity(isPressed: configuration.isPressed))
            .contentShape(shape)
    }
}

private extension SecondaryButtonStyle {
    var shape: RoundedRectangle {
        RoundedRectangle(cornerRadius: Radius.control)
    }

    func opacity(isPressed: Bool) -> Double {
        guard isEnabled else { return 0.4 }
        return isPressed ? 0.7 : 1
    }
}

extension ButtonStyle where Self == PrimaryButtonStyle {
    static var primary: PrimaryButtonStyle { PrimaryButtonStyle() }
}

extension ButtonStyle where Self == SecondaryButtonStyle {
    static var secondary: SecondaryButtonStyle { SecondaryButtonStyle() }
}
