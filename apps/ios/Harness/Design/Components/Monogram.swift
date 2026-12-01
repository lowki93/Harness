import SwiftUI

/// Outlined `H_` tile in the accent colour (40 in the brand header, 88 on startup).
struct Monogram: View {
    enum Size {
        case small
        case large
    }

    let size: Size

    var body: some View {
        Text(verbatim: "H_")
            .font(Typography.monogram(size: fontSize))
            .foregroundStyle(Color(.accent))
            .frame(width: side, height: side)
            .overlay(
                RoundedRectangle(cornerRadius: cornerRadius)
                    .strokeBorder(Color(.accent), lineWidth: lineWidth)
            )
            .accessibilityHidden(true)
    }
}

private extension Monogram {
    var side: CGFloat { size == .small ? MonogramMetrics.smallSide : MonogramMetrics.largeSide }
    var fontSize: CGFloat { size == .small ? MonogramMetrics.smallFont : MonogramMetrics.largeFont }
    var cornerRadius: CGFloat { size == .small ? MonogramMetrics.smallRadius : MonogramMetrics.largeRadius }
    var lineWidth: CGFloat { size == .small ? MonogramMetrics.smallLine : MonogramMetrics.largeLine }
}
