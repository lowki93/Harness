import SwiftUI

/// Type styles of the design system: system sans plus system mono, no downloaded fonts.
/// Each style maps to a text style whose default size matches the token (28, 17, 16, 13, 15), so it follows Dynamic Type.
/// The names differ from SwiftUI's own `Font.title`, `.headline` and `.body` so the two never clash: `.font(.screenTitle)`.
extension Font {
    static let screenTitle = Font.system(.title, design: .default, weight: .semibold)
    static let headlineStrong = Font.system(.headline, design: .default, weight: .semibold)
    static let bodyText = Font.system(.callout, design: .default, weight: .regular)
    static let label = Font.system(.footnote, design: .default, weight: .regular)
    static let mono = Font.system(.subheadline, design: .monospaced, weight: .regular)

    /// Digits of the `CodeField`: monospaced regular 24, fixed size since the box around it is fixed.
    static let code = Font.system(size: 24, weight: .regular, design: .monospaced)

    /// Monogram glyphs: monospaced semibold, fixed size since the tile around it is fixed.
    static let monogramSmall = Font.system(size: 17, weight: .semibold, design: .monospaced)
    static let monogramLarge = Font.system(size: 38, weight: .semibold, design: .monospaced)
}
