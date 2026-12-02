import SwiftUI

/// Border width scale of the design system, used in dot syntax: `.strokeBorder(.accent, lineWidth: .xs)`.
struct Stroke: Sendable {
    let value: CGFloat

    static let xs = Stroke(value: 1)
    static let sm = Stroke(value: 1.5)
    static let md = Stroke(value: 2)
}

extension InsettableShape {
    nonisolated func strokeBorder<S: ShapeStyle>(_ content: S, lineWidth: Stroke, antialiased: Bool = true) -> some View {
        strokeBorder(content, lineWidth: lineWidth.value, antialiased: antialiased)
    }
}
