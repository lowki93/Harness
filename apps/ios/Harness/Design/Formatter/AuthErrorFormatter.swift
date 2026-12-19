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
        /// "Reset your password": the email step.
        case forgotPassword
        /// "Choose a new password": the code and password step.
        case resetPassword
        case changePassword
        case changeEmail
        case deleteUser
        case devices
        /// The Profile form: username and full name.
        case profile
        /// The photo actions of the Profile screen: pick, upload, remove.
        case photo
        /// The code step of an email change.
        case confirmEmail
        /// The Activities tab: the Strava connection.
        case strava
        /// The second-factor step after the password: the passkey sheet or the emailed code.
        case secondFactor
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
        case (.forgotPassword, .tooManyAttempts): localized("auth.error.tooManyAttempts")
        case (.resetPassword, .incorrectCode): localized("auth.error.incorrectCode")
        case (.resetPassword, .codeExpired): localized("auth.error.codeExpired")
        case (.resetPassword, .tooManyAttempts): localized("auth.error.tooManyAttempts")
        case (.changePassword, .incorrectPassword): localized("auth.error.incorrectPassword")
        case (.changePassword, .tooManyAttempts): localized("auth.error.tooManyAttempts")
        case (.changeEmail, .incorrectPassword): localized("auth.error.incorrectPassword")
        case (.changeEmail, .emailUnchanged): localized("auth.error.emailUnchanged")
        case (.changeEmail, .emailTaken): localized("auth.error.emailTaken")
        case (.changeEmail, .tooManyAttempts): localized("auth.error.tooManyAttempts")
        case (.deleteUser, .incorrectPassword): localized("auth.error.incorrectPassword")
        case (.deleteUser, .tooManyAttempts): localized("auth.error.tooManyAttempts")
        case (.profile, .usernameTaken): localized("profile.error.usernameTaken")
        case (.profile, .invalidInput): localized("profile.error.invalidInput")
        case (.profile, .tooManyAttempts): localized("auth.error.tooManyAttempts")
        case (.photo, .invalidInput): localized("profile.error.photoUnsupported")
        case (.photo, .tooManyAttempts): localized("auth.error.tooManyAttempts")
        case (.photo, _): localized("profile.error.photoFailed")
        case (.confirmEmail, .incorrectCode): localized("auth.error.incorrectCode")
        case (.confirmEmail, .codeExpired): localized("auth.error.codeExpired")
        case (.confirmEmail, .emailTaken): localized("auth.error.emailTaken")
        case (.confirmEmail, .tooManyAttempts): localized("auth.error.tooManyAttempts")
        case (.strava, .stravaCancelled): localized("strava.error.cancelled")
        case (.strava, .stravaScopeMissing): localized("strava.error.scopeMissing")
        case (.strava, .stravaConnectionEnded), (.strava, .stravaNotConnected): localized("strava.error.ended")
        case (.strava, .stravaUnavailable): localized("strava.error.unavailable")
        case (.secondFactor, .passkeyRejected): localized("auth.error.passkeyRejected")
        case (.secondFactor, .incorrectCode): localized("auth.error.incorrectCode")
        case (.secondFactor, .tooManyAttempts): localized("auth.error.tooManyAttempts")
        default: localized("auth.error.unexpected")
        }
    }

    /// The notice on Log in after the app ended the session by itself.
    func string(for reason: SignOutReason) -> String {
        switch reason {
        case .sessionExpired: localized("auth.error.sessionExpired")
        case .userDeleted: localized("auth.notice.userDeleted")
        case .codeLinkNotUsed: localized("link.notice.otherDevice")
        case .passwordReset: localized("auth.notice.passwordReset")
        case .secondFactorExpired: localized("auth.notice.secondFactorExpired")
        }
    }

    /// The one-shot line under the email card after a change.
    func string(for status: ChangeStatus) -> String {
        switch status {
        case .passwordChanged: localized("account.status.passwordChanged")
        case .emailChanged: localized("account.status.emailChanged")
        case .codeLinkNotUsed: localized("link.notice.otherDevice")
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
        case .invalidUsername: localized("profile.error.invalidUsername")
        case .invalidFullName: localized("profile.error.invalidFullName")
        }
    }
}

private extension AuthErrorFormatter {
    func localized(_ key: String.LocalizationValue) -> String {
        String(localized: LocalizedStringResource(key, table: "Localizable", locale: locale))
    }
}
