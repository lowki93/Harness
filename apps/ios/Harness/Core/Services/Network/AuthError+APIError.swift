import Foundation

/// The one mapping from request failures to domain errors, shared by every network service (D56).
extension AuthError {
    init(_ error: APIError) {
        self = switch error {
        case .transport: .transport
        case .httpStatus(_, "invalid_input"): .invalidInput
        case .httpStatus(_, "email_taken"): .emailTaken
        case .httpStatus(_, "username_taken"): .usernameTaken
        case .httpStatus(_, "avatar_not_uploaded"): .avatarNotUploaded
        case .httpStatus(_, "storage_unavailable"): .storageUnavailable
        case .httpStatus(_, "too_many_attempts"): .tooManyAttempts
        case .httpStatus(_, "unauthenticated"): .invalidCredentials
        case .httpStatus(_, "session_expired"): .sessionExpired
        case .httpStatus(_, "incorrect_password"): .incorrectPassword
        case .httpStatus(_, "email_unchanged"): .emailUnchanged
        case .httpStatus(_, "incorrect_code"): .incorrectCode
        case .httpStatus(_, "code_expired"): .codeExpired
        case .httpStatus(_, "strava_not_connected"): .stravaNotConnected
        case .httpStatus(_, "strava_connection_ended"): .stravaConnectionEnded
        case .httpStatus(_, "strava_scope_missing"): .stravaScopeMissing
        case .httpStatus(_, "strava_unavailable"): .stravaUnavailable
        case .httpStatus(_, "passkey_rejected"): .passkeyRejected
        case .httpStatus, .invalidURL, .invalidResponse: .unexpected
        }
    }
}

extension AuthError {
    /// Like the shared mapping, except any other 401 means the stored session is no longer valid.
    init(sessionError error: APIError) {
        self = switch error {
        case .httpStatus(401, "session_expired"): .sessionExpired
        case .httpStatus(401, _): .signedOut
        default: AuthError(error)
        }
    }
}
