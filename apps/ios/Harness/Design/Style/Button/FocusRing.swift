import SwiftUI

extension View {
    /// 2 pt accent ring drawn just outside the control while it has keyboard focus.
    nonisolated func focusRing(_ isFocused: Bool, cornerRadius: Radius) -> some View {
        overlay {
            if isFocused {
                RoundedRectangle(cornerRadius: cornerRadius.value + Stroke.md.value)
                    .strokeBorder(.accent, lineWidth: .md)
                    .padding(-(Stroke.md.value + Stroke.md.value))
                    .allowsHitTesting(false)
            }
        }
    }
}
