import SwiftUI

/// Corner radii and control sizes of the design system.
enum Radius {
    static let control: CGFloat = 8
    static let card: CGFloat = 12
}

enum ControlSize {
    static let field: CGFloat = 48
    static let primaryButton: CGFloat = 52
    static let secondaryButton: CGFloat = 48
    static let minimumTarget: CGFloat = 44
}

/// Border widths and state opacities of the design system.
enum Stroke {
    static let hairline: CGFloat = 1
    static let focusRing: CGFloat = 2
    static let focusInset: CGFloat = 2
}

enum Fade {
    static let disabledField = 0.5
    static let disabledButton = 0.4
}

/// Monogram tile metrics: `small` in the brand header, `large` on startup.
enum MonogramMetrics {
    static let smallSide: CGFloat = 40
    static let largeSide: CGFloat = 88
    static let smallFont: CGFloat = 17
    static let largeFont: CGFloat = 38
    static let smallRadius: CGFloat = 9
    static let largeRadius: CGFloat = 20
    static let smallLine: CGFloat = 1.5
    static let largeLine: CGFloat = 2
}
