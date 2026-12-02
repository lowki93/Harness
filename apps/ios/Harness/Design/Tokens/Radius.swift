import SwiftUI

/// Corner radius scale of the design system, used in dot syntax: `RoundedRectangle(cornerRadius: .md)`.
struct Radius: Sendable {
    let value: CGFloat

    static let sm = Radius(value: 8)
    static let md = Radius(value: 12)
    static let lg = Radius(value: 20)
}

extension RoundedRectangle {
    nonisolated init(cornerRadius: Radius) {
        self.init(cornerRadius: cornerRadius.value)
    }
}
