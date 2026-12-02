import SwiftUI

extension View {
    /// 2 pt accent ring drawn just outside the control while it has keyboard focus.
    nonisolated func focusRing(_ isFocused: Bool, cornerRadius: Radius) -> some View {
        let width = Stroke.md
        let offset = Stroke.md
        return overlay {
            if isFocused {
                RoundedRectangle(cornerRadius: cornerRadius.value + offset.value)
                    .strokeBorder(.accent, lineWidth: width)
                    .padding(-(width.value + offset.value))
                    .allowsHitTesting(false)
            }
        }
    }
}
