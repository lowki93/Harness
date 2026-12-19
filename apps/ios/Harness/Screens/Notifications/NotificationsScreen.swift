import SwiftUI

/// The Notifications tab. The view model is shared with the tab bar, which shows its unread count, so the flow owns it.
struct NotificationsScreen: View {
    let viewModel: NotificationsViewModel
    private let formatter = NotificationFormatter()
    private let errorFormatter = AuthErrorFormatter()

    var body: some View {
        VStack(alignment: .leading, spacing: .lg) {
            ScreenTitle("Notifications")

            if let error = viewModel.error {
                ErrorBanner(message: errorFormatter.string(for: error, context: .devices))
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .bannerBackground()
            }

            if viewModel.isLoading {
                loadingList
            } else if viewModel.isEmpty {
                emptyState
            } else {
                list
            }
        }
        .padding(.lg)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(Color.background)
        .toolbar(.hidden, for: .navigationBar)
        // Shown: reads the list and marks it read. Hidden: the next foreground only refreshes the badge (D36).
        // Not a `.task`: leaving the tab mid-read must not cancel the read and show an error.
        .onAppear { Task { await viewModel.show() } }
        .onDisappear(perform: viewModel.hide)
    }
}

private extension NotificationsScreen {
    var emptyState: some View {
        VStack(spacing: .xs) {
            Image(systemName: "bell")
                .font(.screenTitle)
                .foregroundStyle(.textMuted)
                .accessibilityHidden(true)
            Text("No notifications yet")
                .font(.headlineStrong)
                .foregroundStyle(.textPrimary)
            Text("New sign-ins and devices logged out of your account show up here.")
                .font(.label)
                .foregroundStyle(.textSecondary)
                .multilineTextAlignment(.center)
        }
        .accessibilityElement(children: .combine)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    /// Three static rows shaped like `NotificationRow`, in the same card, read as one element.
    var loadingList: some View {
        VStack(spacing: .md) {
            ForEach(0..<3, id: \.self) { index in
                NotificationRowPlaceholder()
                if index < 2 {
                    Divider().overlay(Color.border)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardBackground()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Loading notifications")
    }

    var list: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: .md) {
                VStack(spacing: .md) {
                    ForEach(viewModel.items) { item in
                        NotificationRow(
                            kind: item.kind,
                            title: formatter.title(for: item.kind),
                            message: formatter.body(of: item),
                            time: formatter.time(of: item.createdAt),
                            isUnread: viewModel.isNew(item),
                            accessibilityLabel: formatter.accessibilityLabel(of: item, isNew: viewModel.isNew(item))
                        )
                        if item.id != viewModel.items.last?.id {
                            Divider().overlay(Color.border)
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .cardBackground()

                if viewModel.showsLimitNote {
                    Text("Showing your 50 most recent notifications.")
                        .font(.label)
                        .foregroundStyle(.textMuted)
                }
            }
        }
    }
}
