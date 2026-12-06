import SwiftUI

/// Destructive text link in the danger colour: no border or background, 44 pt minimum target;
/// dims when pressed and when disabled.
struct DangerLinkButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled
    @Environment(\.isFocused) private var isFocused

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.bodyText.weight(.semibold))
            .foregroundStyle(.danger)
            .tint(.danger)
            .frame(minHeight: .lg)
            .focusRing(isFocused, cornerRadius: .sm)
            .opacity(opacity(isPressed: configuration.isPressed))
            .contentShape(Rectangle())
    }
}

private extension DangerLinkButtonStyle {
    func opacity(isPressed: Bool) -> Opacity {
        guard isEnabled else { return .sm }
        return isPressed ? .lg : 1
    }
}

extension ButtonStyle where Self == DangerLinkButtonStyle {
    static var dangerLink: DangerLinkButtonStyle { DangerLinkButtonStyle() }
}
