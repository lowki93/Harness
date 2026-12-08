import SwiftUI

struct SignedInScreen: View {
    @State var viewModel: SignedInViewModel
    private let formatter = AuthErrorFormatter()

    var body: some View {
        VStack(alignment: .leading, spacing: .lg) {
            BrandHeader()

            VStack(alignment: .leading, spacing: .xs) {
                ProfileCard(profile: viewModel.profile, isLoading: viewModel.isLoadingProfile)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .cardBackground()

                if let status = viewModel.status {
                    Text(formatter.string(for: status))
                        .font(.label)
                        .foregroundStyle(.textSecondary)
                }
            }

            Spacer()

            VStack(spacing: .md) {
                Button(action: viewModel.showProfile) {
                    Text("Edit profile")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.secondary)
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

                Button(action: viewModel.showDeleteUser) {
                    Text("Delete account")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.danger)
                .disabled(viewModel.isLoggingOut)
            }
        }
        .padding(.lg)
        .background(Color.background)
        .toolbar(.hidden, for: .navigationBar)
        .task { await viewModel.observeSession() }
        .task { await viewModel.observeProfile() }
        // Shows again after a screen popped back: read the status of the change that just ended.
        .onAppear {
            Task {
                await viewModel.refreshStatus()
                await viewModel.refreshProfile()
            }
        }
        .onChange(of: viewModel.status) { _, status in
            // Announced once, when it arrives (D17).
            if let status { AccessibilityNotification.Announcement(formatter.string(for: status)).post() }
        }
    }
}
