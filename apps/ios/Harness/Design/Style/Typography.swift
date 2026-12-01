import SwiftUI

/// Type styles of the design system: system sans plus system mono, no downloaded fonts.
enum Typography {
    static let title = Font.system(size: 28, weight: .semibold)
    static let headline = Font.system(size: 17, weight: .semibold)
    static let body = Font.system(size: 16)
    static let label = Font.system(size: 13)
    static let mono = Font.system(size: 15, design: .monospaced)

    /// Monogram glyphs: monospaced semibold at the given size.
    static func monogram(size: CGFloat) -> Font {
        .system(size: size, weight: .semibold, design: .monospaced)
    }
}
