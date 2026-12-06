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
            .font(font)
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
    var side: Size { scale == .small ? .md : .xxxxxl }
    var font: Font { scale == .small ? .monogramSmall : .monogramLarge }
    var cornerRadius: Radius { scale == .small ? .sm : .lg }
    var lineWidth: Stroke { scale == .small ? .sm : .md }
}
