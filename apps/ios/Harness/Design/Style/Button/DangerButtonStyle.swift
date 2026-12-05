import SwiftUI

/// Destructive button built from the danger tokens, 52 pt tall; dims when pressed and when disabled.
/// A progress view in its label takes the danger colour through `tint`.
struct DangerButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled
    @Environment(\.isFocused) private var isFocused

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.bodyText.weight(.semibold))
            .foregroundStyle(.danger)
            .tint(.danger)
            .frame(minHeight: .xxl)
            .background(Color.dangerBackground, in: shape)
            .overlay(shape.strokeBorder(Color.dangerBorder, lineWidth: .xs))
            .focusRing(isFocused, cornerRadius: .sm)
            .opacity(opacity(isPressed: configuration.isPressed))
            .contentShape(shape)
    }
}

private extension DangerButtonStyle {
    var shape: RoundedRectangle {
        RoundedRectangle(cornerRadius: .sm)
    }

    func opacity(isPressed: Bool) -> Opacity {
        guard isEnabled else { return .sm }
        return isPressed ? .lg : 1
    }
}

extension ButtonStyle where Self == DangerButtonStyle {
    static var danger: DangerButtonStyle { DangerButtonStyle() }
}
