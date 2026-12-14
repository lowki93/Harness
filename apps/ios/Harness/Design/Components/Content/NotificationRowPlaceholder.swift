import SwiftUI

/// The loading shape of a `NotificationRow`: icon tile, title bar, body bar and a short time bar.
/// The caller labels the whole loading block and draws the card.
struct NotificationRowPlaceholder: View {
    var body: some View {
        HStack(alignment: .top, spacing: .sm) {
            Placeholder(shape: .tile)
                .frame(width: .md, height: .md)
            VStack(alignment: .leading, spacing: .xxs) {
                HStack(spacing: .xs) {
                    Placeholder(shape: .bar)
                        .frame(width: .xxxxl, height: .xxs)
                    Spacer(minLength: Spacing.xs.value)
                    Placeholder(shape: .bar)
                        .frame(width: .sm, height: .xxxs)
                }
                Placeholder(shape: .bar)
                    .frame(height: Size.xxxs.value)
            }
        }
    }
}
