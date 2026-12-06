import SwiftUI

struct DevicesScreen: View {
    @State var viewModel: DevicesViewModel
    private let formatter = AuthErrorFormatter()
    private let deviceFormatter = DeviceFormatter()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: .lg) {
                ScreenTitle("Devices")

                Text("Where you're logged in. Log out any device you don't recognise.")
                    .font(.label)
                    .foregroundStyle(.textSecondary)

                if let error = viewModel.error {
                    ErrorBanner(message: formatter.string(for: error, context: .devices))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .bannerBackground()
                }

                VStack(spacing: .xs) {
                    ForEach(viewModel.devices) { device in
                        row(for: device)
                    }
                }

                if viewModel.showsOthersLoggedOut {
                    Text("Logged out of all other devices.")
                        .font(.label)
                        .foregroundStyle(.accent)
                }

                if let name = viewModel.loggedOutDevice {
                    Text(deviceFormatter.loggedOut(name: name))
                        .font(.label)
                        .foregroundStyle(.accent)
                }

                if viewModel.hasOtherDevices {
                    Button(action: viewModel.requestLogOutOthers) {
                        Text("Log out of all other devices")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.danger)
                    .disabled(viewModel.isWorking)
                }
            }
            .padding(.lg)
        }
        .background(Color.background)
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(.hidden, for: .navigationBar)
        .task { await viewModel.load() }
        .alert("Log out of all other devices?", isPresented: $viewModel.isConfirmingLogOutOthers) {
            Button("Cancel", role: .cancel, action: viewModel.cancelLogOutOthers)
            Button("Log out", role: .destructive) {
                Task { await viewModel.confirmLogOutOthers() }
            }
        } message: {
            Text("You'll stay logged in on this device. The others will need to log in again.")
        }
        .onChange(of: viewModel.showsOthersLoggedOut) { _, shown in
            // Announced once, when it appears.
            if shown {
                AccessibilityNotification.Announcement(String(localized: "Logged out of all other devices.")).post()
            }
        }
        .onChange(of: viewModel.loggedOutDevice) { _, name in
            if let name {
                AccessibilityNotification.Announcement(deviceFormatter.loggedOut(name: name)).post()
            }
        }
    }
}

private extension DevicesScreen {
    func row(for device: Device) -> some View {
        HStack(spacing: .sm) {
            VStack(alignment: .leading, spacing: .xxs) {
                HStack(spacing: .xs) {
                    Text(deviceFormatter.name(of: device))
                        .font(.bodyText.weight(.semibold))
                        .foregroundStyle(.textPrimary)
                    if device.isCurrent {
                        Text("This device")
                            .font(.label.weight(.semibold))
                            .foregroundStyle(.accent)
                            .padding(.horizontal, .xs)
                            .overlay(Capsule().strokeBorder(.accent, lineWidth: .xs))
                    }
                }
                Text("\(deviceFormatter.signedIn(device)) · \(deviceFormatter.activity(device))")
                    .font(.label)
                    .foregroundStyle(.textSecondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(deviceFormatter.accessibilityLabel(of: device))

            if !device.isCurrent {
                Button {
                    Task { await viewModel.logOut(device) }
                } label: {
                    Text("Log out")
                        .padding(.horizontal, .md)
                }
                .buttonStyle(.secondary)
                .disabled(viewModel.isWorking)
                .accessibilityLabel(deviceFormatter.logOutLabel(of: device))
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardBackground()
    }
}
