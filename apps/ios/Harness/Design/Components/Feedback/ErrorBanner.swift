import SwiftUI

/// Form-level error: danger colours, icon, and a VoiceOver announcement when the message appears or changes.
struct ErrorBanner: View {
    let message: String

    var body: some View {
        HStack(alignment: .top, spacing: .sm) {
            Image(systemName: "exclamationmark.circle")
                .accessibilityHidden(true)
            Text(message)
                .font(.label)
            Spacer(minLength: 0)
        }
        .foregroundStyle(.danger)
        .padding(.md)
        .background(.dangerBackground, in: RoundedRectangle(cornerRadius: Radius.control))
        .overlay(
            RoundedRectangle(cornerRadius: Radius.control)
                .strokeBorder(.dangerBorder, lineWidth: 1)
        )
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
