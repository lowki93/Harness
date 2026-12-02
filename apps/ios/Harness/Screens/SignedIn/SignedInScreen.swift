import SwiftUI

struct SignedInScreen: View {
    @State var viewModel: SignedInViewModel

    var body: some View {
        VStack(alignment: .leading, spacing: .lg) {
            BrandHeader()

            InfoCard(label: "Signed in as", value: viewModel.email)
                .frame(maxWidth: .infinity, alignment: .leading)
                .cardBackground()

            Spacer()

            Button {
                Task { await viewModel.logOut() }
            } label: {
                HStack(spacing: .xs) {
                    Text("Log out")
                    if viewModel.isLoggingOut {
                        ProgressView().tint(.textPrimary)
                    }
                }
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(.secondary)
            .disabled(viewModel.isLoggingOut)
        }
        .padding(.lg)
        .background(Color.background)
        .toolbar(.hidden, for: .navigationBar)
    }
}
