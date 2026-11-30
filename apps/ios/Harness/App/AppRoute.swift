import SwiftRouting

/// Every screen of the app. The root swaps between `logIn` and `signedIn`; `signUp` is pushed on Log in.
enum AppRoute: Route {
    /// `notice` is shown above the form, e.g. the expired-session message.
    case logIn(notice: LogInError?)
    case signUp
    /// `verifySession` is true when the screen comes from a stored session that the server has not confirmed yet.
    case signedIn(email: String, verifySession: Bool)

    var name: String {
        switch self {
        case .logIn: "logIn"
        case .signUp: "signUp"
        case .signedIn: "signedIn"
        }
    }
}
