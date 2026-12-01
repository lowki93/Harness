import SwiftUI

/// Launch state while the session is read: large monogram and a small spinner.
struct StartupView: View {
    var body: some View {
        VStack(spacing: Spacing.lg) {
            Monogram(size: .large)
            ProgressView()
                .controlSize(.small)
                .tint(Color(.textSecondary))
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(.background))
    }
}
