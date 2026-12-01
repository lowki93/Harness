package com.harness.app.design.formatter

import com.harness.app.R
import com.harness.app.screens.login.LogInError
import com.harness.app.screens.signup.SignUpError
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class AuthErrorFormatterTests {

    class LogIn {
        @Test
        fun givenEachLogInError_whenFormatting_thenUsesItsString() {
            val expectations = mapOf(
                LogInError.MissingInput to R.string.auth_error_missing_input,
                LogInError.IncorrectCredentials to R.string.auth_error_incorrect_credentials,
                LogInError.TooManyAttempts to R.string.auth_error_too_many_attempts,
                LogInError.Unexpected to R.string.auth_error_unexpected,
                LogInError.SessionExpired to R.string.auth_error_session_expired,
            )
            for ((error, id) in expectations) {
                assertEquals("$error", StringMessage(id), AuthErrorFormatter.message(error))
            }
        }
    }

    class SignUp {
        @Test
        fun givenEachSignUpError_whenFormatting_thenUsesItsString() {
            val expectations = mapOf(
                SignUpError.InvalidEmail to StringMessage(R.string.auth_error_invalid_email),
                SignUpError.InvalidPassword to StringMessage(R.string.auth_error_invalid_password, listOf(8, 128)),
                SignUpError.PasswordsDiffer to StringMessage(R.string.auth_error_passwords_differ),
                SignUpError.InvalidInput to StringMessage(R.string.auth_error_sign_up_invalid_input),
                SignUpError.EmailTaken to StringMessage(R.string.auth_error_email_taken),
                SignUpError.TooManyAttempts to StringMessage(R.string.auth_error_too_many_attempts),
                SignUpError.Unexpected to StringMessage(R.string.auth_error_unexpected),
            )
            for ((error, message) in expectations) {
                assertEquals("$error", message, AuthErrorFormatter.message(error))
            }
        }
    }
}
