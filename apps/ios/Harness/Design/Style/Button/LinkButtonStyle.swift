import SwiftUI

/// Text-only button that keeps the design-system focus ring, used for inline links.
struct LinkButtonStyle: ButtonStyle {
    @Environment(\.isFocused) private var isFocused

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .focusRing(isFocused, cornerRadius: Radius.control)
            .opacity(configuration.isPressed ? Opacity.pressedButton : 1)
    }
}

extension ButtonStyle where Self == LinkButtonStyle {
    static var link: LinkButtonStyle { LinkButtonStyle() }
}
