import Foundation
import Testing
@testable import Harness

struct AuthErrorFormatterTests {
    let english = AuthErrorFormatter(locale: Locale(identifier: "en"))
    let french = AuthErrorFormatter(locale: Locale(identifier: "fr"))

    @Test(arguments: [
        (AuthError.invalidCredentials, "Incorrect email or password", "E-mail ou mot de passe incorrect"),
        (.tooManyAttempts, "Too many attempts, try again later", "Trop de tentatives, réessayez plus tard"),
        (.emailTaken, "An account already exists with this email", "Un compte existe déjà avec cet e-mail"),
        (.sessionExpired, "Your session has expired, please log in again", "Votre session a expiré, veuillez vous reconnecter"),
        (.unexpected, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
        (.transport, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
        (.signedOut, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
    ] as [(AuthError, String, String)])
    func givenAuthError_whenString_thenReturnsEnglishAndFrenchCopy(error: AuthError, en: String, fr: String) {
        #expect(english.string(for: error) == en)
        #expect(french.string(for: error) == fr)
    }

    @Test func givenInvalidInputInLogIn_whenString_thenAsksForEmailAndPassword() {
        #expect(english.string(for: .invalidInput, context: .logIn) == "Enter your email and password")
        #expect(french.string(for: .invalidInput, context: .logIn) == "Saisissez votre e-mail et votre mot de passe")
    }

    @Test func givenInvalidInputInSignUp_whenString_thenDescribesTheRules() {
        #expect(english.string(for: .invalidInput, context: .signUp) == "Enter a valid email address and a password of 8 to 128 characters")
        #expect(french.string(for: .invalidInput, context: .signUp) == "Saisissez une adresse e-mail valide et un mot de passe de 8 à 128 caractères")
    }

    @Test(arguments: [
        (CredentialsError.missingInput, "Enter your email and password", "Saisissez votre e-mail et votre mot de passe"),
        (.invalidEmail, "Enter a valid email address", "Saisissez une adresse e-mail valide"),
        (.invalidPassword, "Password must be 8 to 128 characters", "Le mot de passe doit contenir de 8 à 128 caractères"),
        (.passwordsDiffer, "Passwords do not match", "Les mots de passe ne correspondent pas"),
    ] as [(CredentialsError, String, String)])
    func givenCredentialsError_whenString_thenReturnsEnglishAndFrenchCopy(error: CredentialsError, en: String, fr: String) {
        #expect(english.string(for: error) == en)
        #expect(french.string(for: error) == fr)
    }
}
