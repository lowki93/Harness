import Foundation
import Testing
@testable import Harness

struct AuthErrorFormatterTests {
    let english = AuthErrorFormatter(locale: Locale(identifier: "en"))
    let french = AuthErrorFormatter(locale: Locale(identifier: "fr"))

    @Test(arguments: [
        (LogInError.missingInput, "Enter your email and password", "Saisissez votre e-mail et votre mot de passe"),
        (.incorrectCredentials, "Incorrect email or password", "E-mail ou mot de passe incorrect"),
        (.tooManyAttempts, "Too many attempts, try again later", "Trop de tentatives, réessayez plus tard"),
        (.unexpected, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
        (.sessionExpired, "Your session has expired, please log in again", "Votre session a expiré, veuillez vous reconnecter"),
    ] as [(LogInError, String, String)])
    func givenLogInError_whenString_thenReturnsEnglishAndFrenchCopy(error: LogInError, en: String, fr: String) {
        #expect(english.string(for: error) == en)
        #expect(french.string(for: error) == fr)
    }

    @Test(arguments: [
        (SignUpError.invalidEmail, "Enter a valid email address", "Saisissez une adresse e-mail valide"),
        (.invalidPassword, "Password must be 8 to 128 characters", "Le mot de passe doit contenir de 8 à 128 caractères"),
        (.invalidInput, "Enter a valid email address and a password of 8 to 128 characters", "Saisissez une adresse e-mail valide et un mot de passe de 8 à 128 caractères"),
        (.passwordsDiffer, "Passwords do not match", "Les mots de passe ne correspondent pas"),
        (.emailTaken, "An account already exists with this email", "Un compte existe déjà avec cet e-mail"),
        (.tooManyAttempts, "Too many attempts, try again later", "Trop de tentatives, réessayez plus tard"),
        (.unexpected, "Something went wrong, try again later", "Une erreur s'est produite, réessayez plus tard"),
    ] as [(SignUpError, String, String)])
    func givenSignUpError_whenString_thenReturnsEnglishAndFrenchCopy(error: SignUpError, en: String, fr: String) {
        #expect(english.string(for: error) == en)
        #expect(french.string(for: error) == fr)
    }
}
