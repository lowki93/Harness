import SwiftUI

/// Footer link of an auth screen, such as "No account yet? Sign up".
struct AuthFooter: View {
    let prompt: LocalizedStringKey
    let action: LocalizedStringKey
    let perform: () -> Void

    var body: some View {
        HStack(spacing: .xxs) {
            Text(prompt)
                .foregroundStyle(.textSecondary)
            Button(action, action: perform)
                .buttonStyle(.link)
                .fontWeight(.semibold)
                .foregroundStyle(.accent)
                .frame(minHeight: ControlSize.minimumTarget)
        }
        .font(.bodyText)
    }
}
