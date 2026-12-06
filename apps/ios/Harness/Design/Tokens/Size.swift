import SwiftUI

/// Size scale of the design system, used in dot syntax: `.frame(minHeight: .xxl)`.
/// Names carry no meaning; the call site picks the value.
struct Size: Sendable {
    let value: CGFloat

    static let xxxs = Size(value: 8)
    static let xxs = Size(value: 16)
    static let xs = Size(value: 20)
    static let sm = Size(value: 32)
    static let md = Size(value: 40)
    static let lg = Size(value: 44)
    static let xl = Size(value: 48)
    static let xxl = Size(value: 52)
    static let xxxl = Size(value: 56)
    static let xxxxl = Size(value: 72)
    static let xxxxxl = Size(value: 88)
    /// Height of a `CodeField` box; a named size outside the value-only scale (D32).
    static let codeBox = Size(value: 56)
}

extension View {
    nonisolated func frame(width: Size, height: Size, alignment: Alignment = .center) -> some View {
        frame(width: width.value, height: height.value, alignment: alignment)
    }

    nonisolated func frame(minHeight: Size, alignment: Alignment = .center) -> some View {
        frame(minHeight: minHeight.value, alignment: alignment)
    }

    nonisolated func frame(minWidth: Size, minHeight: Size, alignment: Alignment = .center) -> some View {
        frame(minWidth: minWidth.value, minHeight: minHeight.value, alignment: alignment)
    }
}
