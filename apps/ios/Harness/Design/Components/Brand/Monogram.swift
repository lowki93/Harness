import SwiftUI

/// Outlined `H_` tile in the accent colour (40 in the brand header, 88 on startup).
struct Monogram: View {
    enum Scale {
        case small
        case large
    }

    let scale: Scale

    var body: some View {
        Text(verbatim: "H_")
            .font(.monogram(size: fontSize))
            .foregroundStyle(.accent)
            .frame(width: side, height: side)
            .overlay(
                RoundedRectangle(cornerRadius: cornerRadius)
                    .strokeBorder(.accent, lineWidth: lineWidth)
            )
            .accessibilityHidden(true)
    }
}

private extension Monogram {
    var side: CGFloat { scale == .small ? Size.monogramSmall : Size.monogramLarge }
    var fontSize: CGFloat { scale == .small ? Size.monogramSmallGlyph : Size.monogramLargeGlyph }
    var cornerRadius: CGFloat { scale == .small ? Radius.monogramSmall : Radius.monogramLarge }
    var lineWidth: CGFloat { scale == .small ? Stroke.monogramSmall : Stroke.monogramLarge }
}
