import SwiftRouting
import SwiftUI

/// The signed-in flow: a native tab bar, Activities, Notifications then Settings, each tab with its own navigation stack (D26, D38).
/// The user of the signed-in state goes down the environment, since routes carry no data.
struct AppFlowScreen: View {
    let user: User
    /// Goes up per signal on the profile stream that the user's notifications changed (D22).
    let notificationsChanges: Int
    /// Owns the selected tab: the app opens on Settings (AC12), and a Strava return brings Activities forward.
    @State private var viewModel: AppFlowViewModel
    /// Owned here, not by its tab, so a Strava return is applied whichever tab is shown and before the tab was ever opened.
    @State private var activities: ActivitiesViewModel
    /// Shared with the Notifications tab: the badge and the list read the same count.
    @State private var notifications = appDependencies.makeNotificationsViewModel()
    @Environment(\.scenePhase) private var scenePhase
    private let formatter = NotificationFormatter()

    init(user: User, notificationsChanges: Int) {
        self.user = user
        self.notificationsChanges = notificationsChanges
        _viewModel = State(initialValue: appDependencies.makeAppFlowViewModel(user: user))
        _activities = State(initialValue: appDependencies.makeActivitiesViewModel(user: user))
    }

    var body: some View {
        @Bindable var viewModel = viewModel
        RoutingTabView(tab: $viewModel.selectedTab, destination: AppRoute.self) { destination in
            // RoutingView(tab:) does not tag itself, so the TabView needs these tags to match `selectedTab`.
            // Remove them once the library tags itself: https://github.com/lowki93/swift-routing/issues/182
            RoutingView(tab: AppTab.activities, destination: destination, root: .activities)
                .tabItem {
                    Label("Activities", systemImage: "waveform.path.ecg")
                }
                .tag(AppTab.activities)

            RoutingView(tab: AppTab.notifications, destination: destination, root: .notifications)
                .tabItem {
                    Label("Notifications", systemImage: "bell")
                        .accessibilityLabel(formatter.tabLabel(unread: notifications.unreadCount))
                }
                .badge(notifications.badgeLabel.map { Text(verbatim: $0) })
                .tag(AppTab.notifications)

            RoutingView(tab: AppTab.settings, destination: destination, root: .home)
                .tabItem {
                    Label {
                        Text("Settings")
                    } icon: {
                        TabAvatarImage(
                            initials: viewModel.profile.initials,
                            photo: viewModel.tabPhoto,
                            isSelected: viewModel.selectedTab == .settings
                        )
                    }
                }
                .tag(AppTab.settings)
        }
        .tint(.accent)
        .environment(\.signedInUser, user)
        .environment(\.notificationsViewModel, notifications)
        .environment(\.activitiesViewModel, activities)
        .task { await viewModel.observeProfile() }
        // Strava's answer, from the Strava app or the sheet: Activities comes forward and applies it (D7).
        .task { await viewModel.observeStravaReturns() }
        .task { await activities.observeAuthorization() }
        // The tab item is only read to build the bar, so the photo is loaded here and follows the URL (AC13).
        .task(id: viewModel.profile.avatarURL) { await viewModel.loadPhoto() }
        // The badge is read on open, though the app opens on Settings, and again each time the app comes back (D36).
        .task { await notifications.refresh() }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await notifications.foregrounded() } }
        }
        // A notification was created or read elsewhere: the badge follows, and the shown tab lists it and reads it (AC1, AC4).
        .onChange(of: notificationsChanges) {
            Task { await notifications.notificationsChanged() }
        }
        // The flow is gone (signed out): what a notification read still has in flight must not reach the next session.
        .onDisappear(perform: notifications.end)
    }
}

extension AppFlowScreen {
    /// The unread badge uses the `badge` tokens: white on the system red is only 3.4:1, below AA.
    /// Set once at launch, before any tab bar exists, since UIKit applies appearance values as a view enters a window.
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
    }
}

extension EnvironmentValues {
    /// The user of the signed-in state, set by `AppFlowScreen`; `nil` outside the signed-in flow.
    @Entry var signedInUser: User?
    /// The Notifications tab's view model, owned by `AppFlowScreen`; `nil` outside the signed-in flow.
    @Entry var notificationsViewModel: NotificationsViewModel?
    /// The Activities tab's view model, owned by `AppFlowScreen`; `nil` outside the signed-in flow.
    @Entry var activitiesViewModel: ActivitiesViewModel?
}
