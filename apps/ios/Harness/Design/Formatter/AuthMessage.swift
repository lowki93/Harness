/// User-facing copy for the account screens (English, D10, D13, D24).
enum AuthMessage {
    static let emailTaken = "An account already exists with this email"
    static let incorrectCredentials = "Incorrect email or password"
    static let tooManyAttempts = "Too many attempts, try again later"
    static let sessionExpired = "Your session has expired, please log in again"
    static let unexpected = "Something went wrong, try again later"
    static let missingLogInInput = "Enter your email and password"
    static let invalidEmail = "Enter a valid email address"
    static let invalidPassword = "Password must be \(Password.minimumLength) to \(Password.maximumLength) characters"
    static let passwordsDiffer = "Passwords do not match"
}
