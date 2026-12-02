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
    }

    func string(for error: AuthError, context: Context = .logIn) -> String {
        switch (error, context) {
        case (.invalidInput, .logIn): localized("auth.error.missingInput")
        case (.invalidInput, .signUp): localized("auth.error.invalidSignUpInput")
        case (.invalidCredentials, _): localized("auth.error.incorrectCredentials")
        case (.tooManyAttempts, _): localized("auth.error.tooManyAttempts")
        case (.emailTaken, _): localized("auth.error.emailTaken")
        case (.sessionExpired, _): localized("auth.error.sessionExpired")
        case (.transport, _), (.signedOut, _), (.unexpected, _): localized("auth.error.unexpected")
        }
    }

    func string(for error: CredentialsError) -> String {
        switch error {
        case .missingInput: localized("auth.error.missingInput")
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
