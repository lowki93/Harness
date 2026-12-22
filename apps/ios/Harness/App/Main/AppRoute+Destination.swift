import SwiftRouting
import SwiftUI

/// Route → SwiftUI screen. View models come from the global `appDependencies`; each screen takes only its view model (D47).
extension AppRoute: RouteDestination {
    static func view(for route: AppRoute) -> some View {
        AppRouteDestination(route: route)
    }
}

/// Reads the signed-in user from the flow, so Signed in shows it without reading storage again,
/// and the router of the stack, which every screen needs to push or pop.
private struct AppRouteDestination: View {
    @Environment(\.signedInUser) private var user
    @Environment(\.router) private var router
    @Environment(\.tabRouter) private var tabRouter
    @Environment(\.notificationsViewModel) private var notifications
    @Environment(\.activitiesViewModel) private var activities
    let route: AppRoute

    var body: some View {
        switch (route, user) {
        case (.home, let user?):
            SignedInScreen(viewModel: appDependencies.makeSignedInViewModel(user: user, router: router, tabRouter: tabRouter))
        case (.home, nil):
            // Unreachable: AppFlowScreen is only shown while signed in, with the user set.
            EmptyView()
        case (.profile, _):
            ProfileScreen(viewModel: appDependencies.makeProfileViewModel(router: router))
        case (.changePassword, _):
            ChangePasswordScreen(viewModel: appDependencies.makeChangePasswordViewModel(router: router))
        case (.changeEmail, _):
            ChangeEmailScreen(viewModel: appDependencies.makeChangeEmailViewModel(router: router))
        case (.confirmEmail, _):
            ConfirmEmailScreen(viewModel: appDependencies.makeConfirmEmailViewModel(router: router))
        case (.deleteUser, _):
            DeleteUserScreen(viewModel: appDependencies.makeDeleteUserViewModel(router: router))
        case (.devices, _):
            DevicesScreen(viewModel: appDependencies.makeDevicesViewModel())
        case (.security, _):
            SecurityScreen(viewModel: appDependencies.makeSecurityViewModel(router: router))
        case (.activities, _):
            if let activities {
                ActivitiesScreen(viewModel: activities)
            }
        case (.notifications, _):
            if let notifications {
                NotificationsScreen(viewModel: notifications)
            }
        case (.notificationSettings, _):
            NotificationSettingsScreen(viewModel: appDependencies.makeNotificationSettingsViewModel())
        }
    }
}
