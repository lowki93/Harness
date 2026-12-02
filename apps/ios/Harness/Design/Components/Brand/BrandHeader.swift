import SwiftUI

/// Monogram and the "Harness" wordmark in a row, at the top of every screen.
struct BrandHeader: View {
    var body: some View {
        HStack(spacing: .sm) {
            Monogram(scale: .small)
            Text(verbatim: "Harness")
                .font(.headlineStrong)
                .foregroundStyle(.textPrimary)
        }
        .accessibilityElement(children: .combine)
    }
}
