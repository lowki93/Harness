import SwiftRouting

/// Screens of the signed-out flow; `signUp` is pushed on Log in (D59).
enum AuthRoute: Route {
    case logIn
    case signUp

    var name: String {
        switch self {
        case .logIn: "logIn"
        case .signUp: "signUp"
        }
    }
}
