import SwiftUI

/// A static block in the `field` colour that stands in for content still loading: no animation.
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
        switch shape {
        case .bar, .tile:
            RoundedRectangle(cornerRadius: .sm)
                .fill(.field)
                .accessibilityHidden(true)
        case .circle:
            Circle()
                .fill(.field)
                .accessibilityHidden(true)
        case .pill:
            Capsule()
                .fill(.field)
                .accessibilityHidden(true)
        }
    }
}
