import SwiftUI

/// Launch state while the session is read: large monogram and a small spinner.
struct StartupView: View {
    var body: some View {
        VStack(spacing: .lg) {
            Monogram(scale: .large)
            ProgressView()
                .controlSize(.small)
                .tint(.textSecondary)
        }
    }
}
