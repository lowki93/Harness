import SwiftUI

struct SignedInScreen: View {
    @State var viewModel: SignedInViewModel

    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.lg) {
            BrandHeader()

            InfoCard(label: "Signed in as", value: viewModel.email)

            Spacer()

            Button {
                Task { await viewModel.logOut() }
            } label: {
                HStack(spacing: Spacing.xs) {
                    Text("Log out")
                    if viewModel.isLoggingOut {
                        ProgressView().tint(Color(.textPrimary))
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
