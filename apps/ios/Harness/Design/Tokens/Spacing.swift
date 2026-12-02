import SwiftUI

/// Spacing scale of the design system (docs/design/README.md), used in dot syntax:
/// `HStack(spacing: .xs)`, `.padding(.lg)`.
struct Spacing: Sendable {
    let value: CGFloat

    static let xxs = Spacing(value: 4)
    static let xs = Spacing(value: 8)
    static let sm = Spacing(value: 12)
    static let md = Spacing(value: 16)
    static let lg = Spacing(value: 24)
    static let xl = Spacing(value: 32)
}

extension VStack {
    init(alignment: HorizontalAlignment = .center, spacing: Spacing, @ViewBuilder content: () -> Content) {
        self.init(alignment: alignment, spacing: spacing.value, content: content)
    }
}

extension HStack {
    init(alignment: VerticalAlignment = .center, spacing: Spacing, @ViewBuilder content: () -> Content) {
        self.init(alignment: alignment, spacing: spacing.value, content: content)
    }
}

extension View {
    nonisolated func padding(_ spacing: Spacing) -> some View {
        padding(spacing.value)
    }

    nonisolated func padding(_ edges: Edge.Set, _ spacing: Spacing) -> some View {
        padding(edges, spacing.value)
    }
}
