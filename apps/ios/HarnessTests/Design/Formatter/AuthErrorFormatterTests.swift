import Foundation
import Testing
@testable import Harness

struct AuthErrorFormatterTests {
    let english = AuthErrorFormatter(locale: Locale(identifier: "en"))
    let french = AuthErrorFormatter(locale: Locale(identifier: "fr"))

    @Test func givenUserDeletedReason_whenString_thenReturnsEnglishAndFrenchCopy() {
        #expect(english.string(for: SignOutReason.userDeleted) == "Your account was deleted.")
        #expect(french.string(for: SignOutReason.userDeleted) == "Votre compte a été supprimé.")
    }

    @Test func givenCodeLinkNotUsed_whenString_thenReturnsEnglishAndFrenchCopyForTheNoticeAndTheStatus() {
        let en = "Open this link on the device where you asked for the code, or type the code there."
        let fr = "Ouvrez ce lien sur l'appareil où vous avez demandé le code, ou saisissez-y le code."

        #expect(english.string(for: SignOutReason.codeLinkNotUsed) == en)
        #expect(french.string(for: SignOutReason.codeLinkNotUsed) == fr)
        #expect(english.string(for: ChangeStatus.codeLinkNotUsed) == en)
        #expect(french.string(for: ChangeStatus.codeLinkNotUsed) == fr)
    }

    @Test(arguments: [
        (AuthError.incorrectPassword, "Incorrect password", "Mot de passe incorrect"),
        (.tooManyAttempts, "Too many attempts, try again later", "Trop de tentatives, réessayez plus tard"),
        (.transport, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
        (.unexpected, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
    ] as [(AuthError, String, String)])
    func givenAuthErrorInDeleteUser_whenString_thenReturnsEnglishAndFrenchCopy(error: AuthError, en: String, fr: String) {
        #expect(english.string(for: error, context: .deleteUser) == en)
        #expect(french.string(for: error, context: .deleteUser) == fr)
    }

    @Test(arguments: [
        (AuthError.invalidCredentials, "Incorrect email or password", "E-mail ou mot de passe incorrect"),
        (.tooManyAttempts, "Too many attempts, try again later", "Trop de tentatives, réessayez plus tard"),
        (.sessionExpired, "Your session has expired, please log in again", "Votre session a expiré, veuillez vous reconnecter"),
        (.invalidInput, "Enter your email and password", "Saisissez votre e-mail et votre mot de passe"),
        (.emailTaken, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
        (.unexpected, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
        (.transport, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
        (.signedOut, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
    ] as [(AuthError, String, String)])
    func givenAuthErrorInLogIn_whenString_thenReturnsEnglishAndFrenchCopy(error: AuthError, en: String, fr: String) {
        #expect(english.string(for: error, context: .logIn) == en)
        #expect(french.string(for: error, context: .logIn) == fr)
    }

    @Test(arguments: [
        (AuthError.emailTaken, "An account already exists with this email", "Un compte existe déjà avec cet e-mail"),
        (.tooManyAttempts, "Too many attempts, try again later", "Trop de tentatives, réessayez plus tard"),
        (.invalidInput, "Enter a valid email address and a password of 8 to 128 characters", "Saisissez une adresse e-mail valide et un mot de passe de 8 à 128 caractères"),
        (.invalidCredentials, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
        (.sessionExpired, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
        (.unexpected, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
        (.transport, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
        (.signedOut, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
    ] as [(AuthError, String, String)])
    func givenAuthErrorInSignUp_whenString_thenReturnsEnglishAndFrenchCopy(error: AuthError, en: String, fr: String) {
        #expect(english.string(for: error, context: .signUp) == en)
        #expect(french.string(for: error, context: .signUp) == fr)
    }

    @Test(arguments: [
        (AuthError.incorrectCode, "Incorrect code", "Code incorrect"),
        (.codeExpired, "This code has expired, send a new one", "Ce code a expiré, envoyez-en un nouveau"),
        (.tooManyAttempts, "Too many attempts, try again later", "Trop de tentatives, réessayez plus tard"),
        (.transport, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
        (.unexpected, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
        (.invalidCredentials, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
    ] as [(AuthError, String, String)])
    func givenAuthErrorInVerify_whenString_thenReturnsEnglishAndFrenchCopy(error: AuthError, en: String, fr: String) {
        #expect(english.string(for: error, context: .verify) == en)
        #expect(french.string(for: error, context: .verify) == fr)
    }

    @Test(arguments: [
        (CredentialsError.missingEmail, "Enter your email", "Saisissez votre e-mail"),
        (.missingPassword, "Enter your password", "Saisissez votre mot de passe"),
        (.invalidEmail, "Enter a valid email address", "Saisissez une adresse e-mail valide"),
        (.invalidPassword, "Password must be 8 to 128 characters", "Le mot de passe doit contenir de 8 à 128 caractères"),
        (.passwordsDiffer, "Passwords do not match", "Les mots de passe ne correspondent pas"),
        (.invalidUsername, "3 to 20 characters: a–z, 0–9, - and _", "De 3 à 20 caractères : a–z, 0–9, - et _"),
        (.invalidFullName, "Up to 50 characters", "50 caractères au maximum"),
    ] as [(CredentialsError, String, String)])
    func givenCredentialsError_whenString_thenReturnsEnglishAndFrenchCopy(error: CredentialsError, en: String, fr: String) {
        #expect(english.string(for: error) == en)
        #expect(french.string(for: error) == fr)
    }

    @Test(arguments: [
        (AuthError.usernameTaken, "That username's taken", "Ce nom d'utilisateur est déjà pris"),
        (.invalidInput, "Check the fields and try again", "Vérifiez les champs et réessayez"),
        (.tooManyAttempts, "Too many attempts, try again later", "Trop de tentatives, réessayez plus tard"),
        (.transport, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
        (.incorrectCode, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
    ] as [(AuthError, String, String)])
    func givenAuthErrorInProfile_whenString_thenReturnsEnglishAndFrenchCopy(error: AuthError, en: String, fr: String) {
        #expect(english.string(for: error, context: .profile) == en)
        #expect(french.string(for: error, context: .profile) == fr)
    }

    @Test(arguments: [
        (AuthError.invalidInput, "We can't use that photo. Try another one", "Impossible d'utiliser cette photo. Essayez-en une autre"),
        (.tooManyAttempts, "Too many attempts, try again later", "Trop de tentatives, réessayez plus tard"),
        (.transport, "Couldn't update your photo. Try again", "Impossible de mettre à jour votre photo. Réessayez"),
        (.storageUnavailable, "Couldn't update your photo. Try again", "Impossible de mettre à jour votre photo. Réessayez"),
        (.avatarNotUploaded, "Couldn't update your photo. Try again", "Impossible de mettre à jour votre photo. Réessayez"),
        (.unexpected, "Couldn't update your photo. Try again", "Impossible de mettre à jour votre photo. Réessayez"),
    ] as [(AuthError, String, String)])
    func givenAuthErrorInPhoto_whenString_thenReturnsEnglishAndFrenchCopy(error: AuthError, en: String, fr: String) {
        #expect(english.string(for: error, context: .photo) == en)
        #expect(french.string(for: error, context: .photo) == fr)
    }

    @Test(arguments: [
        (AuthError.tooManyAttempts, "Too many attempts, try again later", "Trop de tentatives, réessayez plus tard"),
        (.transport, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
        (.unexpected, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
        (.incorrectCode, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
    ] as [(AuthError, String, String)])
    func givenAuthErrorInForgotPassword_whenString_thenReturnsEnglishAndFrenchCopy(error: AuthError, en: String, fr: String) {
        #expect(english.string(for: error, context: .forgotPassword) == en)
        #expect(french.string(for: error, context: .forgotPassword) == fr)
    }

    @Test(arguments: [
        (AuthError.incorrectCode, "Incorrect code", "Code incorrect"),
        (.codeExpired, "This code has expired, send a new one", "Ce code a expiré, envoyez-en un nouveau"),
        (.tooManyAttempts, "Too many attempts, try again later", "Trop de tentatives, réessayez plus tard"),
        (.transport, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
        (.unexpected, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
    ] as [(AuthError, String, String)])
    func givenAuthErrorInResetPassword_whenString_thenReturnsEnglishAndFrenchCopy(error: AuthError, en: String, fr: String) {
        #expect(english.string(for: error, context: .resetPassword) == en)
        #expect(french.string(for: error, context: .resetPassword) == fr)
    }

    @Test(arguments: [
        (AuthError.incorrectPassword, "Incorrect password", "Mot de passe incorrect"),
        (.tooManyAttempts, "Too many attempts, try again later", "Trop de tentatives, réessayez plus tard"),
        (.transport, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
        (.unexpected, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
        (.sessionExpired, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
    ] as [(AuthError, String, String)])
    func givenAuthErrorInChangePassword_whenString_thenReturnsEnglishAndFrenchCopy(error: AuthError, en: String, fr: String) {
        #expect(english.string(for: error, context: .changePassword) == en)
        #expect(french.string(for: error, context: .changePassword) == fr)
    }

    @Test(arguments: [
        (AuthError.incorrectPassword, "Incorrect password", "Mot de passe incorrect"),
        (.emailUnchanged, "This is already your email", "C'est déjà votre e-mail"),
        (.emailTaken, "An account already exists with this email", "Un compte existe déjà avec cet e-mail"),
        (.tooManyAttempts, "Too many attempts, try again later", "Trop de tentatives, réessayez plus tard"),
        (.transport, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
        (.unexpected, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
    ] as [(AuthError, String, String)])
    func givenAuthErrorInChangeEmail_whenString_thenReturnsEnglishAndFrenchCopy(error: AuthError, en: String, fr: String) {
        #expect(english.string(for: error, context: .changeEmail) == en)
        #expect(french.string(for: error, context: .changeEmail) == fr)
    }

    @Test(arguments: [
        (AuthError.incorrectCode, "Incorrect code", "Code incorrect"),
        (.codeExpired, "This code has expired, send a new one", "Ce code a expiré, envoyez-en un nouveau"),
        (.emailTaken, "An account already exists with this email", "Un compte existe déjà avec cet e-mail"),
        (.tooManyAttempts, "Too many attempts, try again later", "Trop de tentatives, réessayez plus tard"),
        (.transport, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
    ] as [(AuthError, String, String)])
    func givenAuthErrorInConfirmEmail_whenString_thenReturnsEnglishAndFrenchCopy(error: AuthError, en: String, fr: String) {
        #expect(english.string(for: error, context: .confirmEmail) == en)
        #expect(french.string(for: error, context: .confirmEmail) == fr)
    }

    @Test(arguments: [
        (ChangeStatus.passwordChanged, "Password changed", "Mot de passe modifié"),
        (.emailChanged, "Email changed", "E-mail modifié"),
    ] as [(ChangeStatus, String, String)])
    func givenChangeStatus_whenString_thenReturnsEnglishAndFrenchCopy(status: ChangeStatus, en: String, fr: String) {
        #expect(english.string(for: status) == en)
        #expect(french.string(for: status) == fr)
    }

    @Test(arguments: [
        (AuthError.stravaCancelled, "Strava connection cancelled.", "Connexion à Strava annulée."),
        (.stravaScopeMissing, "Harness needs permission to read and create your activities.", "Harness a besoin de l'autorisation de lire et de créer vos activités."),
        (.stravaConnectionEnded, "Your Strava connection has ended. Connect again.", "Votre connexion à Strava a pris fin. Reconnectez-vous."),
        (.stravaNotConnected, "Your Strava connection has ended. Connect again.", "Votre connexion à Strava a pris fin. Reconnectez-vous."),
        (.stravaUnavailable, "Strava is unavailable right now. Try again.", "Strava est indisponible pour le moment. Réessayez."),
        (.transport, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
        (.unexpected, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
    ] as [(AuthError, String, String)])
    func givenAuthErrorInStrava_whenString_thenReturnsEnglishAndFrenchCopy(error: AuthError, en: String, fr: String) {
        #expect(english.string(for: error, context: .strava) == en)
        #expect(french.string(for: error, context: .strava) == fr)
    }
}

struct AuthErrorFormatterSecondFactorTests {
    let english = AuthErrorFormatter(locale: Locale(identifier: "en"))
    let french = AuthErrorFormatter(locale: Locale(identifier: "fr"))

    @Test(arguments: [
        (AuthError.passkeyRejected, "The passkey did not go through. Try again or get a code by email.", "La clé d'accès n'a pas abouti. Réessayez ou recevez un code par e-mail."),
        (.incorrectCode, "Incorrect code", "Code incorrect"),
        (.tooManyAttempts, "Too many attempts, try again later", "Trop de tentatives, réessayez plus tard"),
        (.transport, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
    ] as [(AuthError, String, String)])
    func givenAuthErrorInSecondFactor_whenString_thenReturnsEnglishAndFrenchCopy(error: AuthError, en: String, fr: String) {
        #expect(english.string(for: error, context: .secondFactor) == en)
        #expect(french.string(for: error, context: .secondFactor) == fr)
    }

    @Test func givenPasswordResetReason_whenString_thenAsksToLogIn() {
        #expect(english.string(for: SignOutReason.passwordReset) == "Your password was changed. Log in with your new password.")
        #expect(french.string(for: SignOutReason.passwordReset) == "Votre mot de passe a été modifié. Connectez-vous avec votre nouveau mot de passe.")
    }

    @Test func givenSecondFactorExpiredReason_whenString_thenAsksToEnterThePasswordAgain() {
        #expect(english.string(for: SignOutReason.secondFactorExpired) == "That step expired. Enter your password again to continue.")
        #expect(french.string(for: SignOutReason.secondFactorExpired) == "Cette étape a expiré. Saisissez à nouveau votre mot de passe pour continuer.")
    }
}
