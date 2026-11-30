import Testing
@testable import Harness

struct AuthErrorMessageTests {
    @Test(arguments: [
        (AuthError.invalidCredentials, "Incorrect email or password"),
        (.tooManyAttempts, "Too many attempts, try again later"),
        (.invalidInput, "Enter your email and password"),
        (.transport, "Something went wrong, try again later"),
        (.unexpected, "Something went wrong, try again later"),
    ] as [(AuthError, String)])
    func givenError_whenLogInMessage_thenReturnsEnglishCopy(error: AuthError, expected: String) {
        #expect(error.logInMessage == expected)
    }

    @Test(arguments: [
        (AuthError.emailTaken, "An account already exists with this email"),
        (.tooManyAttempts, "Too many attempts, try again later"),
        (.invalidCredentials, "Something went wrong, try again later"),
        (.transport, "Something went wrong, try again later"),
    ] as [(AuthError, String)])
    func givenError_whenSignUpMessage_thenReturnsEnglishCopy(error: AuthError, expected: String) {
        #expect(error.signUpMessage == expected)
    }
}
