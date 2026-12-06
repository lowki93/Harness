import SwiftUI

/// Text link for a secondary action, in one colour (`.accentLink` for a neutral one, `.dangerLink` for a
/// destructive one): no border or background, 44 pt minimum target; dims when pressed and when disabled.
struct TextLinkButtonStyle: ButtonStyle {
    let color: Color

    @Environment(\.isEnabled) private var isEnabled
    @Environment(\.isFocused) private var isFocused

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.bodyText.weight(.semibold))
            .foregroundStyle(color)
            .tint(color)
            .frame(minHeight: .lg)
            .focusRing(isFocused, cornerRadius: .sm)
            .opacity(opacity(isPressed: configuration.isPressed))
            .contentShape(Rectangle())
    }
}

private extension TextLinkButtonStyle {
    func opacity(isPressed: Bool) -> Opacity {
        guard isEnabled else { return .sm }
        return isPressed ? .lg : 1
    }
}

extension ButtonStyle where Self == TextLinkButtonStyle {
    static var accentLink: TextLinkButtonStyle { TextLinkButtonStyle(color: .accent) }
    static var dangerLink: TextLinkButtonStyle { TextLinkButtonStyle(color: .danger) }
}
