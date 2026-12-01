import SwiftUI

struct SignedInScreen: View {
    @State var viewModel: SignedInViewModel

    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.lg) {
            BrandHeader(title: "Harness")

            VStack(alignment: .leading, spacing: Spacing.xxs) {
                Text("Signed in as")
                    .font(Typography.label)
                    .foregroundStyle(Color(.textSecondary))
                Text(viewModel.email)
                    .font(Typography.mono)
                    .foregroundStyle(Color(.textPrimary))
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(Spacing.md)
            .background(Color(.surface), in: RoundedRectangle(cornerRadius: Radius.card))
            .overlay(RoundedRectangle(cornerRadius: Radius.card).strokeBorder(Color(.border), lineWidth: 1))
            .accessibilityElement(children: .combine)

            Spacer()

            Button {
                Task { await viewModel.logOut() }
            } label: {
                HStack(spacing: Spacing.xs) {
                    Text("Log out")
                    if viewModel.isLoggingOut {
                        ProgressView()
                    }
                }
            }
            .buttonStyle(.secondary)
            .disabled(viewModel.isLoggingOut)
        }
        .padding(Spacing.lg)
        .background(Color(.background))
        .toolbar(.hidden, for: .navigationBar)
    }
}
