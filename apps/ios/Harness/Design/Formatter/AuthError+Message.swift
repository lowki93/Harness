/// User-facing text for each failure, per screen: the two forms do not report the same errors (D32).
extension AuthError {
    var logInMessage: String {
        switch self {
        case .invalidCredentials: AuthMessage.incorrectCredentials
        case .tooManyAttempts: AuthMessage.tooManyAttempts
        case .invalidInput: AuthMessage.missingLogInInput
        default: AuthMessage.unexpected
        }
    }

    var signUpMessage: String {
        switch self {
        case .emailTaken: AuthMessage.emailTaken
        case .tooManyAttempts: AuthMessage.tooManyAttempts
        default: AuthMessage.unexpected
        }
    }
}
