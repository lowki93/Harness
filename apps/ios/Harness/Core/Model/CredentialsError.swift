import Foundation

/// Why the typed credentials cannot be sent, found on the device before any request.
enum CredentialsError: Error, Equatable {
    case missingInput
    case invalidEmail
    case invalidPassword
    case passwordsDiffer
}
