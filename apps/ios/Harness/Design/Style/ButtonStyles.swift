import SwiftUI

/// Filled accent button, 52 pt tall; dims when pressed and when disabled.
struct PrimaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled
    @Environment(\.isFocused) private var isFocused

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Typography.body.weight(.semibold))
            .foregroundStyle(Color(.onAccent))
            .frame(maxWidth: .infinity, minHeight: ControlSize.primaryButton)
            .tint(Color(.onAccent))
            .background(Color(.accent), in: RoundedRectangle(cornerRadius: Radius.control))
            .focusRing(isFocused, cornerRadius: Radius.control)
            .opacity(opacity(isPressed: configuration.isPressed))
            .contentShape(RoundedRectangle(cornerRadius: Radius.control))
    }
}

private extension PrimaryButtonStyle {
    func opacity(isPressed: Bool) -> Double {
        guard isEnabled else { return Fade.disabledButton }
        return isPressed ? 0.85 : 1
    }
}

/// Outlined button on the surface colour, used for secondary actions such as Log out.
struct SecondaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled
    @Environment(\.isFocused) private var isFocused

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Typography.body.weight(.semibold))
            .foregroundStyle(Color(.textPrimary))
            .frame(maxWidth: .infinity, minHeight: ControlSize.secondaryButton)
            .background(Color(.surface), in: shape)
            .overlay(shape.strokeBorder(Color(.borderField), lineWidth: Stroke.hairline))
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
        guard isEnabled else { return Fade.disabledButton }
        return isPressed ? 0.7 : 1
    }
}

/// Text-only button that keeps the design-system focus ring, used for inline links.
struct LinkButtonStyle: ButtonStyle {
    @Environment(\.isFocused) private var isFocused

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .focusRing(isFocused, cornerRadius: Radius.control)
            .opacity(configuration.isPressed ? 0.7 : 1)
    }
}

extension ButtonStyle where Self == LinkButtonStyle {
    static var link: LinkButtonStyle { LinkButtonStyle() }
}

extension ButtonStyle where Self == PrimaryButtonStyle {
    static var primary: PrimaryButtonStyle { PrimaryButtonStyle() }
}

extension ButtonStyle where Self == SecondaryButtonStyle {
    static var secondary: SecondaryButtonStyle { SecondaryButtonStyle() }
}

extension View {
    /// 2 pt accent ring drawn just outside the control while it has keyboard focus.
    nonisolated func focusRing(_ isFocused: Bool, cornerRadius: CGFloat) -> some View {
        overlay {
            if isFocused {
                RoundedRectangle(cornerRadius: cornerRadius + Stroke.focusInset)
                    .strokeBorder(Color(.accent), lineWidth: Stroke.focusRing)
                    .padding(-(Stroke.focusInset + Stroke.focusRing))
                    .allowsHitTesting(false)
            }
        }
    }
}
