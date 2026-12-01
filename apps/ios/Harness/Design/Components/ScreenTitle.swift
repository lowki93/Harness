import SwiftUI

/// Large heading at the top of a screen, exposed to VoiceOver as a header.
struct ScreenTitle: View {
    private let text: LocalizedStringKey

    init(_ text: LocalizedStringKey) {
        self.text = text
    }

    var body: some View {
        Text(text)
            .font(Typography.title)
            .foregroundStyle(Color(.textPrimary))
            .accessibilityAddTraits(.isHeader)
    }
}
