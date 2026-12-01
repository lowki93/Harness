import SwiftUI

/// Type styles of the design system: system sans plus system mono, no downloaded fonts.
/// Each style maps to a text style whose default size matches the token (28, 17, 16, 13, 15), so it follows Dynamic Type.
enum Typography {
    static let title = Font.system(.title, design: .default, weight: .semibold)
    static let headline = Font.system(.headline, design: .default, weight: .semibold)
    static let body = Font.system(.callout, design: .default, weight: .regular)
    static let label = Font.system(.footnote, design: .default, weight: .regular)
    static let mono = Font.system(.subheadline, design: .monospaced, weight: .regular)

    /// Monogram glyphs: monospaced semibold at the given size. Fixed, since the tile around it is fixed.
    static func monogram(size: CGFloat) -> Font {
        .system(size: size, weight: .semibold, design: .monospaced)
    }
}
