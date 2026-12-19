import SwiftRouting

/// Screens of the signed-out flow; `signUp` is pushed on Log in (D59), `checkEmail` after sign up or an unverified log in (D26),
/// `forgotPassword` from Log in and `resetPassword` after the code was requested (D20).
/// `secondFactor` follows a log in that needs a second factor (D14).
/// Routes carry no data: the email and the second-factor step come from `AuthRepository`.
enum AuthRoute: Route {
    case logIn
    case signUp
    case checkEmail
    case forgotPassword
    case resetPassword
    case secondFactor

    var name: String {
        switch self {
        case .logIn: "logIn"
        case .signUp: "signUp"
        case .checkEmail: "checkEmail"
        case .forgotPassword: "forgotPassword"
        case .resetPassword: "resetPassword"
        case .secondFactor: "secondFactor"
        }
    }
}
