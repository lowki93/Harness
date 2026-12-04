import Foundation

/// Domain failures the screens map to copy.
enum AuthError: Error, Equatable {
    case invalidInput
    case emailTaken
    case invalidCredentials
    case tooManyAttempts
    /// The verification code does not match.
    case incorrectCode
    /// The code is past its 15 minutes or burnt by too many wrong attempts: ask for a new one.
    case codeExpired
    /// The stored session expired on the server (shows the expired message).
    case sessionExpired
    /// No session, or the server rejected it for another reason (back to Log in silently).
    /// Also a stale verification token on verify or resend.
    case signedOut
    /// The server could not be reached; the stored session is kept.
    case transport
    case unexpected
}
