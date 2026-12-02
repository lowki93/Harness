import SwiftUI

extension View {
    /// 2 pt accent ring drawn just outside the control while it has keyboard focus.
    nonisolated func focusRing(_ isFocused: Bool, cornerRadius: CGFloat) -> some View {
        overlay {
            if isFocused {
                RoundedRectangle(cornerRadius: cornerRadius + Stroke.focusInset)
                    .strokeBorder(.accent, lineWidth: Stroke.focusRing)
                    .padding(-(Stroke.focusInset + Stroke.focusRing))
                    .allowsHitTesting(false)
            }
        }
    }
}
