import SwiftUI

/// Monogram and the "Harness" wordmark in a row, at the top of every screen.
struct BrandHeader: View {
    var body: some View {
        HStack(spacing: Spacing.sm) {
            Monogram(size: .small)
            Text(verbatim: "Harness")
                .font(Typography.headline)
                .foregroundStyle(Color(.textPrimary))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}
