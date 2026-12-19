import SwiftUI

struct SecurityScreen: View {
    @State var viewModel: SecurityViewModel

    var body: some View {
        VStack(spacing: .md) {
            twoFactorCard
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
        .task { await viewModel.load() }
    }
}

private extension SecurityScreen {
    /// Read-only: passkeys are added and removed on the web (AC12).
    var twoFactorCard: some View {
        VStack(alignment: .leading, spacing: .xs) {
            InfoCard(label: "Two-factor authentication", value: twoFactorValue)
                .frame(maxWidth: .infinity, alignment: .leading)
                .cardBackground()
            FieldHint(text: "Add or remove passkeys on the web.")
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    var twoFactorValue: String {
        if let status = viewModel.twoFactor {
            return status.isEnabled
                ? String(localized: "security.twoFactor.on \(status.passkeyCount)")
                : String(localized: "security.twoFactor.off")
        }
        return viewModel.loadFailed ? String(localized: "security.twoFactor.unavailable") : String(localized: "security.twoFactor.loading")
    }
}
