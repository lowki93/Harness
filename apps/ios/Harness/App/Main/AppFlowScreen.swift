import SwiftRouting
import SwiftUI

/// The signed-in flow: a native tab bar, Notifications then Settings, each tab with its own navigation stack (D26, D38).
/// The user of the signed-in state goes down the environment, since routes carry no data.
struct AppFlowScreen: View {
    let user: User
    /// The app opens on Settings (AC12).
    @State private var selectedTab = AppTab.settings
    @State private var viewModel: AppFlowViewModel
    /// Shared with the Notifications tab: the badge and the list read the same count.
    @State private var notifications = appDependencies.makeNotificationsViewModel()
    @Environment(\.scenePhase) private var scenePhase
    private let formatter = NotificationFormatter()

    init(user: User) {
        self.user = user
        _viewModel = State(initialValue: appDependencies.makeAppFlowViewModel(user: user))
    }

    var body: some View {
        RoutingTabView(tab: $selectedTab, destination: AppRoute.self) { destination in
            RoutingView(tab: AppTab.notifications, destination: destination, root: .notifications)
                .tabItem {
                    Label("Notifications", systemImage: "bell")
                        .accessibilityLabel(formatter.tabLabel(unread: notifications.unreadCount))
                }
                .badge(notifications.badgeLabel.map { Text(verbatim: $0) })

            RoutingView(tab: AppTab.settings, destination: destination, root: .home)
                .tabItem {
                    Label {
                        Text("Settings")
                    } icon: {
                        TabAvatarImage(
                            initials: viewModel.profile.initials,
                            url: viewModel.profile.avatarURL,
                            isSelected: selectedTab == .settings
                        )
                    }
                }
        }
        .tint(.accent)
        .environment(\.signedInUser, user)
        .environment(\.notificationsViewModel, notifications)
        .task { await viewModel.observeProfile() }
        // The badge is read on open, though the app opens on Settings, and again each time the app comes back (D36).
        .task { await notifications.refresh() }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await notifications.foregrounded() } }
        }
        .onAppear(perform: Self.styleBadge)
    }
}

private extension AppFlowScreen {
    /// The unread badge uses the `badge` tokens: white on the system red is only 3.4:1, below AA.
    static func styleBadge() {
        let appearance = UITabBarAppearance()
        appearance.configureWithDefaultBackground()
        let item = UITabBarItemAppearance()
        item.normal.badgeBackgroundColor = UIColor(resource: .badge)
        item.normal.badgeTextAttributes = [.foregroundColor: UIColor(resource: .onBadge)]
        item.selected.badgeBackgroundColor = UIColor(resource: .badge)
        item.selected.badgeTextAttributes = [.foregroundColor: UIColor(resource: .onBadge)]
        appearance.stackedLayoutAppearance = item
        appearance.inlineLayoutAppearance = item
        appearance.compactInlineLayoutAppearance = item
        UITabBar.appearance().standardAppearance = appearance
        UITabBar.appearance().scrollEdgeAppearance = appearance
    }
}

extension EnvironmentValues {
    /// The user of the signed-in state, set by `AppFlowScreen`; `nil` outside the signed-in flow.
    @Entry var signedInUser: User?
    /// The Notifications tab's view model, owned by `AppFlowScreen`; `nil` outside the signed-in flow.
    @Entry var notificationsViewModel: NotificationsViewModel?
}
