import SwiftUI

/// Footer link of an auth screen, such as "No account yet? Sign up".
struct AuthFooter: View {
    let prompt: LocalizedStringKey
    let action: LocalizedStringKey
    let perform: () -> Void

    var body: some View {
        HStack(spacing: Spacing.xxs) {
            Text(prompt)
                .foregroundStyle(Color(.textSecondary))
            Button(action, action: perform)
                .buttonStyle(.plain)
                .fontWeight(.semibold)
                .foregroundStyle(Color(.accent))
                .frame(minHeight: ControlSize.minimumTarget)
        }
        .font(Typography.body)
        .frame(maxWidth: .infinity)
    }
}
