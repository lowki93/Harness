import Foundation

/// Why the typed credentials cannot be sent, found on the device before any request.
enum CredentialsError: Error, Equatable {
    case missingEmail
    case missingPassword
    case invalidEmail
    case invalidPassword
    case passwordsDiffer
    case invalidUsername
    case invalidFullName
}
