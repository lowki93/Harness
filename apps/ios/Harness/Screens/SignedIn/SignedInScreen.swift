import SwiftUI

struct SignedInScreen: View {
    @State var viewModel: SignedInViewModel

    var body: some View {
        VStack(spacing: 24) {
            Text("Signed in as")
                .foregroundStyle(.secondary)
            Text(viewModel.email)
                .font(.title2.bold())
            Button("Log out") {
                Task { await viewModel.logOut() }
            }
            .buttonStyle(.borderedProminent)
            .disabled(viewModel.isLoggingOut)
        }
        .navigationTitle("Harness")
        .navigationBarBackButtonHidden()
        .task { await viewModel.verify() }
    }
}
