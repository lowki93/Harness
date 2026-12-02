import SwiftUI

extension View {
    /// Card chrome: padding, fill and hairline border. Apply it after the caller has sized the content,
    /// for example `.frame(maxWidth: .infinity, alignment: .leading).cardBackground()`.
    func cardBackground(
        fill: Color = .surface,
        border: Color = .border,
        radius: CGFloat = Radius.card
    ) -> some View {
        padding(.md)
            .background(fill, in: RoundedRectangle(cornerRadius: radius))
            .overlay(RoundedRectangle(cornerRadius: radius).strokeBorder(border, lineWidth: Stroke.hairline))
    }

    /// Danger card chrome for a form-level error.
    func bannerBackground() -> some View {
        cardBackground(fill: .dangerBackground, border: .dangerBorder, radius: Radius.control)
    }
}
