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
            twoFactorRow
                .frame(maxWidth: .infinity, alignment: .leading)
                .cardBackground()
            FieldHint(text: "Add or remove passkeys on the web.")
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    @ViewBuilder
    var twoFactorRow: some View {
        if let value = twoFactorValue {
            InfoCard(label: "Two-factor authentication", value: value)
        } else {
            loadingRow
        }
    }

    /// Static placeholder shaped like the value, read as one element while the status loads.
    var loadingRow: some View {
        VStack(alignment: .leading, spacing: .xxs) {
            Text("Two-factor authentication")
                .font(.label)
                .foregroundStyle(.textSecondary)
            Placeholder(shape: .bar)
                .frame(width: .xxxxl, height: .xxs)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Loading two-factor status")
    }

    /// `nil` while the status is still loading.
    var twoFactorValue: String? {
        if let status = viewModel.twoFactor {
            return status.isEnabled
                ? String(localized: "security.twoFactor.on \(status.passkeyCount)")
                : String(localized: "security.twoFactor.off")
        }
        return viewModel.loadFailed ? String(localized: "security.twoFactor.unavailable") : nil
    }
}
