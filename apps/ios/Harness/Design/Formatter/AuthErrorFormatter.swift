import Foundation

/// Turns the error models of the account screens into localized text from the String Catalog (D52).
struct AuthErrorFormatter {
    let locale: Locale

    init(locale: Locale = .current) {
        self.locale = locale
    }

    /// Screen the error is shown on; `invalidInput` reads differently on each.
    enum Context {
        case logIn
        case signUp
        case verify
    }

    /// Errors that cannot happen on the screen (an expired session while signing up) read as unexpected.
    func string(for error: AuthError, context: Context) -> String {
        switch (context, error) {
        case (.logIn, .invalidInput): localized("auth.error.missingInput")
        case (.logIn, .invalidCredentials): localized("auth.error.incorrectCredentials")
        case (.logIn, .tooManyAttempts): localized("auth.error.tooManyAttempts")
        case (.logIn, .sessionExpired): localized("auth.error.sessionExpired")
        case (.signUp, .invalidInput): localized("auth.error.invalidSignUpInput")
        case (.signUp, .emailTaken): localized("auth.error.emailTaken")
        case (.signUp, .tooManyAttempts): localized("auth.error.tooManyAttempts")
        case (.verify, .incorrectCode): localized("auth.error.incorrectCode")
        case (.verify, .codeExpired): localized("auth.error.codeExpired")
        case (.verify, .tooManyAttempts): localized("auth.error.tooManyAttempts")
        default: localized("auth.error.unexpected")
        }
    }

    func string(for error: CredentialsError) -> String {
        switch error {
        case .missingEmail: localized("auth.error.missingEmail")
        case .missingPassword: localized("auth.error.missingPassword")
        case .invalidEmail: localized("auth.error.invalidEmail")
        case .invalidPassword:
            String(
                format: localized("auth.error.invalidPassword"),
                locale: locale,
                Password.minimumLength,
                Password.maximumLength
            )
        case .passwordsDiffer: localized("auth.error.passwordsDiffer")
        }
    }
}

private extension AuthErrorFormatter {
    func localized(_ key: String.LocalizationValue) -> String {
        String(localized: LocalizedStringResource(key, table: "Localizable", locale: locale))
    }
}
