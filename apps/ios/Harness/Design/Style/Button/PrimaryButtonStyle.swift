import SwiftUI

/// Filled accent button, 52 pt tall; dims when pressed and when disabled.
struct PrimaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled
    @Environment(\.isFocused) private var isFocused

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.bodyText.weight(.semibold))
            .foregroundStyle(.onAccent)
            .frame(minHeight: .xxl)
            .tint(.onAccent)
            .background(.accent, in: RoundedRectangle(cornerRadius: .sm))
            .focusRing(isFocused, cornerRadius: .sm)
            .opacity(opacity(isPressed: configuration.isPressed))
            .contentShape(RoundedRectangle(cornerRadius: .sm))
    }
}

private extension PrimaryButtonStyle {
    func opacity(isPressed: Bool) -> Opacity {
        guard isEnabled else { return .sm }
        return isPressed ? .lg : 1
    }
}

extension ButtonStyle where Self == PrimaryButtonStyle {
    static var primary: PrimaryButtonStyle { PrimaryButtonStyle() }
}
