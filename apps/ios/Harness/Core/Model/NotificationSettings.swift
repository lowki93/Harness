/// Where a notification can be delivered. iOS shows both switches, but only email reaches this app's User: push goes to Android.
enum NotificationChannel: Sendable, Hashable, CaseIterable {
    case email
    case push
}

/// The two switches of one notification type.
struct ChannelSwitches: Sendable, Hashable {
    var email: Bool
    var push: Bool

    /// Every switch is on until the User turns one off.
    static let allOn = ChannelSwitches(email: true, push: true)

    subscript(channel: NotificationChannel) -> Bool {
        get {
            switch channel {
            case .email: email
            case .push: push
            }
        }
        set {
            switch channel {
            case .email: email = newValue
            case .push: push = newValue
            }
        }
    }
}

/// The 2×2 matrix of notification types by channel.
struct NotificationSettings: Sendable, Hashable {
    var newSignIn: ChannelSwitches
    var deviceLoggedOut: ChannelSwitches

    subscript(kind: NotificationKind) -> ChannelSwitches {
        get {
            switch kind {
            case .newSignIn: newSignIn
            case .deviceLoggedOut: deviceLoggedOut
            }
        }
        set {
            switch kind {
            case .newSignIn: newSignIn = newValue
            case .deviceLoggedOut: deviceLoggedOut = newValue
            }
        }
    }
}
