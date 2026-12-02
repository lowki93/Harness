import SwiftUI

/// Opacity scale of the design system, used in dot syntax: `.opacity(.sm)`.
struct Opacity: Sendable, ExpressibleByIntegerLiteral {
    let value: Double

    init(value: Double) { self.value = value }

    /// `1` is fully opaque.
    init(integerLiteral value: Int) { self.value = Double(value) }

    static let sm = Opacity(value: 0.4)
    static let md = Opacity(value: 0.5)
    static let lg = Opacity(value: 0.85)
}

extension View {
    nonisolated func opacity(_ opacity: Opacity) -> some View {
        self.opacity(opacity.value)
    }
}
