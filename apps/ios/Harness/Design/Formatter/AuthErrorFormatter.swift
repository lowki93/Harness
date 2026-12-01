import Foundation

/// Turns the typed error states of the account screens into localized text from the String Catalog (D52).
struct AuthErrorFormatter {
    let locale: Locale

    init(locale: Locale = .current) {
        self.locale = locale
    }

    func string(for error: LogInError) -> String {
        switch error {
        case .missingInput: localized("auth.error.missingInput")
        case .incorrectCredentials: localized("auth.error.incorrectCredentials")
        case .tooManyAttempts: localized("auth.error.tooManyAttempts")
        case .unexpected: localized("auth.error.unexpected")
        case .sessionExpired: localized("auth.error.sessionExpired")
        }
    }

    func string(for error: SignUpError) -> String {
        switch error {
        case .invalidEmail: localized("auth.error.invalidEmail")
        case .invalidPassword:
            String(
                format: localized("auth.error.invalidPassword"),
                locale: locale,
                Password.minimumLength,
                Password.maximumLength
            )
        case .invalidInput: localized("auth.error.invalidSignUpInput")
        case .passwordsDiffer: localized("auth.error.passwordsDiffer")
        case .emailTaken: localized("auth.error.emailTaken")
        case .tooManyAttempts: localized("auth.error.tooManyAttempts")
        case .unexpected: localized("auth.error.unexpected")
        }
    }
}

private extension AuthErrorFormatter {
    func localized(_ key: String.LocalizationValue) -> String {
        String(localized: LocalizedStringResource(key, table: "Localizable", locale: locale))
    }
}
