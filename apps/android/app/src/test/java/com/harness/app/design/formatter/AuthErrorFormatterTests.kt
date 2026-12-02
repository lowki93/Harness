package com.harness.app.design.formatter

import com.harness.app.R
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.CredentialsError
import com.harness.app.design.formatter.AuthErrorFormatter.Context
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class AuthErrorFormatterTests {

    private companion object {
        /** Every `AuthError` case: a new one must be added to both context maps. */
        const val ALL_AUTH_ERRORS = 8
    }

    class LogIn {
        @Test
        fun givenEachAuthError_whenFormattingForLogIn_thenUsesItsString() {
            val expectations = mapOf(
                AuthError.InvalidInput to R.string.auth_error_missing_input,
                AuthError.InvalidCredentials to R.string.auth_error_incorrect_credentials,
                AuthError.TooManyAttempts to R.string.auth_error_too_many_attempts,
                AuthError.SessionExpired to R.string.auth_error_session_expired,
                AuthError.SignedOut to R.string.auth_error_unexpected,
                AuthError.EmailTaken to R.string.auth_error_unexpected,
                AuthError.Transport to R.string.auth_error_unexpected,
                AuthError.Unexpected to R.string.auth_error_unexpected,
            )
            assertEquals(ALL_AUTH_ERRORS, expectations.size)
            for ((error, id) in expectations) {
                assertEquals("$error", StringMessage(id), AuthErrorFormatter.message(error, Context.LogIn))
            }
        }

        @Test
        fun givenAnErrorThatCannotHappenOnLogIn_whenFormatting_thenReadsAsUnexpected() {
            assertEquals(
                StringMessage(R.string.auth_error_unexpected),
                AuthErrorFormatter.message(AuthError.EmailTaken, Context.LogIn),
            )
        }
    }

    class SignUp {
        @Test
        fun givenEachAuthError_whenFormattingForSignUp_thenUsesItsString() {
            val expectations = mapOf(
                AuthError.InvalidInput to R.string.auth_error_sign_up_invalid_input,
                AuthError.EmailTaken to R.string.auth_error_email_taken,
                AuthError.TooManyAttempts to R.string.auth_error_too_many_attempts,
                AuthError.InvalidCredentials to R.string.auth_error_unexpected,
                AuthError.SessionExpired to R.string.auth_error_unexpected,
                AuthError.SignedOut to R.string.auth_error_unexpected,
                AuthError.Transport to R.string.auth_error_unexpected,
                AuthError.Unexpected to R.string.auth_error_unexpected,
            )
            assertEquals(ALL_AUTH_ERRORS, expectations.size)
            for ((error, id) in expectations) {
                assertEquals("$error", StringMessage(id), AuthErrorFormatter.message(error, Context.SignUp))
            }
        }

        @Test
        fun givenAnErrorThatCannotHappenOnSignUp_whenFormatting_thenReadsAsUnexpected() {
            assertEquals(
                StringMessage(R.string.auth_error_unexpected),
                AuthErrorFormatter.message(AuthError.SessionExpired, Context.SignUp),
            )
        }
    }

    class Credentials {
        @Test
        fun givenEachCredentialsError_whenFormatting_thenUsesItsString() {
            val expectations = mapOf(
                CredentialsError.MissingEmail to StringMessage(R.string.auth_error_missing_email),
                CredentialsError.MissingPassword to StringMessage(R.string.auth_error_missing_password),
                CredentialsError.InvalidEmail to StringMessage(R.string.auth_error_invalid_email),
                CredentialsError.InvalidPassword to StringMessage(R.string.auth_error_invalid_password, listOf(8, 128)),
                CredentialsError.PasswordsDiffer to StringMessage(R.string.auth_error_passwords_differ),
            )
            for ((error, message) in expectations) {
                assertEquals("$error", message, AuthErrorFormatter.message(error))
            }
        }
    }
}
