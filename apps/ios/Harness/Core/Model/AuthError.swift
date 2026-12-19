import Foundation

/// Domain failures the screens map to copy.
enum AuthError: Error, Equatable {
    case invalidInput
    case emailTaken
    case invalidCredentials
    /// The current password typed to confirm a change is wrong (`403`, never `401`, so the session stays).
    case incorrectPassword
    /// The new email is the one the account already has.
    case emailUnchanged
    case tooManyAttempts
    /// The username is held by someone else, or reserved (`409`).
    case usernameTaken
    /// The photo is not in storage, or is not an allowed type or size: the upload did not reach it (`400`).
    case avatarNotUploaded
    /// Photo storage is not available right now (`503`).
    case storageUnavailable
    /// The verification code does not match.
    case incorrectCode
    /// The code is past its 15 minutes or burnt by too many wrong attempts: ask for a new one.
    case codeExpired
    /// The stored session expired on the server (shows the expired message).
    case sessionExpired
    /// Strava has no connection for this User (`409`).
    case stravaNotConnected
    /// Strava ended the connection, for example the User revoked access on Strava (`409`).
    case stravaConnectionEnded
    /// A required Strava permission was not granted (`400`).
    case stravaScopeMissing
    /// Strava is not configured, did not answer or is over quota (`503`).
    case stravaUnavailable
    /// The Strava authorization ended without a connection: Strava reported a cancel, or the return did not match the request
    /// the app started (D10). Never sent by the API.
    case stravaCancelled
    /// No session, or the server rejected it for another reason (back to Log in silently).
    /// Also a stale verification token on verify or resend.
    case signedOut
    /// The passkey assertion was refused: the second-factor step stays.
    case passkeyRejected
    /// The server could not be reached; the stored session is kept.
    case transport
    case unexpected
}
