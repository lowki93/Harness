import SwiftUI

struct NotificationSettingsScreen: View {
    @State var viewModel: NotificationSettingsViewModel
    private let formatter = NotificationFormatter()
    private let errorFormatter = AuthErrorFormatter()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: .lg) {
                if let error = viewModel.error {
                    ErrorBanner(message: errorFormatter.string(for: error, context: .devices))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .bannerBackground()
                }

                if viewModel.isLoading {
                    loadingGroups
                } else {
                    ForEach(NotificationKind.allCases, id: \.self) { kind in
                        group(for: kind)
                    }
                }

                pushNote

                Text("Security emails (password changed, email changed, account deleted) are always sent.")
                    .font(.label)
                    .foregroundStyle(.textMuted)
            }
            .padding(.lg)
        }
        .background(Color.background)
        .navigationTitle("Notifications")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(.hidden, for: .navigationBar)
        .task { await viewModel.load() }
    }
}

private extension NotificationSettingsScreen {
    /// A type's title and footer, over one card with its Email and Push switches.
    func group(for kind: NotificationKind) -> some View {
        VStack(alignment: .leading, spacing: .xs) {
            Text(formatter.title(for: kind))
                .font(.headlineStrong)
                .foregroundStyle(.textPrimary)
                .accessibilityAddTraits(.isHeader)
            VStack(spacing: 0) {
                switchRow(kind, .email)
                Divider().overlay(Color.border)
                switchRow(kind, .push)
            }
            .padding(.horizontal, .md)
            .background(.surface, in: RoundedRectangle(cornerRadius: .md))
            .overlay(RoundedRectangle(cornerRadius: .md).strokeBorder(.border, lineWidth: .xs))
            Text(formatter.footer(for: kind))
                .font(.label)
                .foregroundStyle(.textSecondary)
        }
    }

    /// One placeholder group per kind: a title bar over a card of two rows (a label bar and a switch-sized pill), read as one element.
    var loadingGroups: some View {
        VStack(alignment: .leading, spacing: .lg) {
            ForEach(NotificationKind.allCases, id: \.self) { _ in
                VStack(alignment: .leading, spacing: .xs) {
                    Placeholder(shape: .bar)
                        .frame(width: .xxxxl, height: .xxs)
                    VStack(spacing: 0) {
                        loadingRow
                        Divider().overlay(Color.border)
                        loadingRow
                    }
                    .padding(.horizontal, .md)
                    .background(.surface, in: RoundedRectangle(cornerRadius: .md))
                    .overlay(RoundedRectangle(cornerRadius: .md).strokeBorder(.border, lineWidth: .xs))
                }
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Loading settings")
    }

    var loadingRow: some View {
        HStack {
            Placeholder(shape: .bar)
                .frame(width: .xxxxl, height: .xxs)
            Spacer()
            Capsule()
                .fill(.field)
                .frame(width: .xl, height: .sm)
        }
        .frame(minHeight: .xxl)
    }

    /// The native toggle, tinted `accent`: its state is read by VoiceOver as on or off (AC31).
    func switchRow(_ kind: NotificationKind, _ channel: NotificationChannel) -> some View {
        Toggle(
            formatter.channelName(channel),
            isOn: Binding(
                get: { viewModel.isOn(kind, channel) },
                set: { isOn in Task { await viewModel.set(kind, channel, to: isOn) } }
            )
        )
        .font(.bodyText)
        .foregroundStyle(.textPrimary)
        .tint(.accent)
        .frame(minHeight: .xxl)
        .disabled(!viewModel.isLoaded || viewModel.isSaving)
        .accessibilityLabel(formatter.switchLabel(kind, channel))
    }

    /// Push goes to Android Devices; this app only shows the notifications in its tab (AC20).
    var pushNote: some View {
        HStack(alignment: .top, spacing: .sm) {
            Image(systemName: "info.circle")
                .accessibilityHidden(true)
            Text("Push notifications are sent to your Android devices. This iPhone shows them here, in the Notifications tab.")
                .font(.label)
        }
        .foregroundStyle(.textSecondary)
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardBackground()
        .accessibilityElement(children: .combine)
    }
}
