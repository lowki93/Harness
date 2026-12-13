import SwiftUI

/// A static block in the `border` colour that stands in for content still loading: no animation.
/// The caller sizes it with tokens and labels the whole loading block; the block itself is hidden from VoiceOver.
struct Placeholder: View {
    enum Shape {
        case bar
        case circle
        case pill
        case tile
    }

    let shape: Shape

    var body: some View {
        shapeView
            .fill(Color.border)
            .accessibilityHidden(true)
    }

    private var shapeView: AnyShape {
        switch shape {
        case .bar, .tile: AnyShape(RoundedRectangle(cornerRadius: .sm))
        case .circle: AnyShape(Circle())
        case .pill: AnyShape(Capsule())
        }
    }
}
