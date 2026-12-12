import SwiftUI

struct SecurityScreen: View {
    let viewModel: SecurityViewModel

    var body: some View {
        VStack(spacing: .md) {
            Button(action: viewModel.showChangeEmail) {
                Text("Change email")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.secondary)
            Button(action: viewModel.showChangePassword) {
                Text("Change password")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.secondary)
            Button(action: viewModel.showDevices) {
                Text("Devices")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.secondary)
            Spacer()
            Button(action: viewModel.showDeleteUser) {
                Text("Delete account")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.danger)
        }
        .padding(.lg)
        .background(Color.background)
        .navigationTitle("Sign-in & security")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(.hidden, for: .navigationBar)
    }
}
