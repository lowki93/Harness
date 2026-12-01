import Foundation

/// Domain failures the screens map to copy.
enum AuthError: Error, Equatable {
    case invalidInput
    case emailTaken
    case invalidCredentials
    case tooManyAttempts
    /// The stored session expired on the server (shows the expired message).
    case sessionExpired
    /// No session, or the server rejected it for another reason (back to Log in silently).
    case signedOut
    /// The server could not be reached; the stored session is kept.
    case transport
    case unexpected
}
