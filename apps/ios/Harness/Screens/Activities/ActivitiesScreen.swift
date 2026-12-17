import SwiftUI

/// The Activities tab. The view model is owned by the flow, which also brings this tab forward when Strava returns.
struct ActivitiesScreen: View {
    @Bindable var viewModel: ActivitiesViewModel
    private let errorFormatter = AuthErrorFormatter()

    var body: some View {
        VStack(alignment: .leading, spacing: .lg) {
            header

            if let notice = viewModel.notice {
                ErrorBanner(message: errorFormatter.string(for: notice, context: .strava))
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .bannerBackground()
            }

            if let error = viewModel.error {
                errorBanner(error)
            }

            content
        }
        .padding(.lg)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(Color.background)
        .toolbar(.hidden, for: .navigationBar)
        // Not a `.task`: leaving the tab mid-read must not cancel the read and show an error.
        .onAppear { Task { await viewModel.load() } }
        .onChange(of: viewModel.phase) { old, phase in
            if phase == .connected, old != .loading {
                AccessibilityNotification.Announcement(String(localized: "Connected to Strava")).post()
            }
        }
        .alert("Disconnect Strava?", isPresented: $viewModel.isConfirmingDisconnect) {
            Button("Cancel", role: .cancel, action: viewModel.cancelDisconnect)
            Button("Disconnect", role: .destructive) {
                Task { await viewModel.confirmDisconnect() }
            }
        } message: {
            Text("Harness will stop showing your Strava activities and ask Strava to revoke access. Your activities on Strava are not deleted.")
        }
    }
}

private extension ActivitiesScreen {
    var header: some View {
        VStack(alignment: .leading, spacing: .xxs) {
            HStack(spacing: 0) {
                ScreenTitle("Activities")
                    .frame(maxWidth: .infinity, alignment: .leading)
                if viewModel.phase == .connected {
                    actions
                }
            }
            if viewModel.phase == .connected {
                Text("Connected to Strava")
                    .font(.label)
                    .foregroundStyle(.textSecondary)
            }
        }
    }

    /// "+" and the "More actions" menu. Add activity comes with the activity list, so "+" is off until then.
    var actions: some View {
        HStack(spacing: 0) {
            Button {} label: {
                Image(systemName: "plus")
                    .frame(width: .lg, height: .lg)
            }
            .disabled(true)
            .accessibilityLabel("Add activity")

            Menu {
                Button(role: .destructive, action: viewModel.requestDisconnect) {
                    Label("Disconnect", systemImage: "xmark.circle")
                }
            } label: {
                Image(systemName: "ellipsis.circle")
                    .frame(width: .lg, height: .lg)
            }
            .accessibilityLabel("More actions")
        }
        .foregroundStyle(.accent)
    }

    func errorBanner(_ error: AuthError) -> some View {
        HStack(alignment: .center, spacing: .sm) {
            ErrorBanner(message: errorFormatter.string(for: error, context: .strava))
                .frame(maxWidth: .infinity, alignment: .leading)
            Button("Retry") { Task { await viewModel.load() } }
                .buttonStyle(.dangerLink)
        }
        .bannerBackground()
    }

    @ViewBuilder
    var content: some View {
        if viewModel.isSavingConnection {
            savingPlaceholder
        } else if viewModel.isLoading {
            loadingPlaceholder
        } else {
            switch viewModel.phase {
            case .unavailable: unavailableCard
            case .disconnected: connectCard
            case .loading, .connected: EmptyView()
            }
        }
    }

    var unavailableCard: some View {
        Text("Strava is not available.")
            .font(.bodyText)
            .foregroundStyle(.textPrimary)
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
            .padding(.vertical, .md)
            .cardBackground()
    }

    var connectCard: some View {
        VStack(alignment: .leading, spacing: .md) {
            Text("Connect your Strava account")
                .font(.headlineStrong)
                .foregroundStyle(.textPrimary)
            Text("See your recent Strava activities here and add manual ones.")
                .font(.label)
                .foregroundStyle(.textSecondary)
            ConnectWithStravaButton { Task { await viewModel.connect() } }
                .disabled(viewModel.isConnecting)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardBackground()
    }

    /// While the status is read: one static block shaped like the connect card.
    var loadingPlaceholder: some View {
        Placeholder(shape: .tile)
            .frame(height: Size.xxxxl.value)
            .frame(maxWidth: .infinity)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Loading Strava")
    }

    /// While the connection is saved: static rows, read as one element (D9, ADR-0036).
    var savingPlaceholder: some View {
        VStack(spacing: .md) {
            ForEach(0..<4, id: \.self) { index in
                HStack(alignment: .top, spacing: .sm) {
                    Placeholder(shape: .tile)
                        .frame(width: .md, height: .md)
                    VStack(alignment: .leading, spacing: .xxs) {
                        Placeholder(shape: .bar).frame(width: .xxxxl, height: .xxs)
                        Placeholder(shape: .bar).frame(width: .xxxxl, height: .xxs)
                        Placeholder(shape: .bar).frame(width: .xxxxl, height: .xxs)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if index < 3 {
                    Divider().overlay(Color.border)
                }
            }
        }
        .cardBackground()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Connecting to Strava")
    }
}
