import Foundation

/// The one mapping from request failures to domain errors, shared by the Auth and User network services (D56).
extension AuthError {
    init(_ error: APIError) {
        self = switch error {
        case .transport: .transport
        case .httpStatus(_, "invalid_input"): .invalidInput
        case .httpStatus(_, "email_taken"): .emailTaken
        case .httpStatus(_, "too_many_attempts"): .tooManyAttempts
        case .httpStatus(_, "unauthenticated"): .invalidCredentials
        case .httpStatus(_, "session_expired"): .sessionExpired
        case .httpStatus, .invalidURL, .invalidResponse: .unexpected
        }
    }
}
