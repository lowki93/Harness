import SwiftUI

/// Form-level error content: danger colours, icon, and a VoiceOver announcement when the message appears or changes.
/// The caller sizes it, then draws the card with `.bannerBackground()`.
struct ErrorBanner: View {
    let message: String

    var body: some View {
        HStack(alignment: .top, spacing: .sm) {
            Image(systemName: "exclamationmark.circle")
                .accessibilityHidden(true)
            Text(message)
                .font(.label)
        }
        .foregroundStyle(.danger)
        .accessibilityElement(children: .combine)
        .onAppear { announce() }
        .onChange(of: message) { announce() }
    }
}

private extension ErrorBanner {
    func announce() {
        AccessibilityNotification.Announcement(message).post()
    }
}
