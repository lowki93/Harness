package com.harness.app.design.formatter

import com.harness.app.R
import com.harness.app.core.model.Password
import com.harness.app.screens.login.LogInError
import com.harness.app.screens.signup.SignUpError

/** Turns the typed error states of the account screens into localized string resources (D52). */
internal object AuthErrorFormatter {

    fun message(error: LogInError): StringMessage = when (error) {
        LogInError.MissingInput -> StringMessage(R.string.auth_error_missing_input)
        LogInError.IncorrectCredentials -> StringMessage(R.string.auth_error_incorrect_credentials)
        LogInError.TooManyAttempts -> StringMessage(R.string.auth_error_too_many_attempts)
        LogInError.Unexpected -> StringMessage(R.string.auth_error_unexpected)
        LogInError.SessionExpired -> StringMessage(R.string.auth_error_session_expired)
    }

    fun message(error: SignUpError): StringMessage = when (error) {
        SignUpError.InvalidEmail -> StringMessage(R.string.auth_error_invalid_email)
        SignUpError.InvalidPassword -> StringMessage(
            R.string.auth_error_invalid_password,
            listOf(Password.MINIMUM_LENGTH, Password.MAXIMUM_LENGTH),
        )
        SignUpError.InvalidInput -> StringMessage(R.string.auth_error_sign_up_invalid_input)
        SignUpError.PasswordsDiffer -> StringMessage(R.string.auth_error_passwords_differ)
        SignUpError.EmailTaken -> StringMessage(R.string.auth_error_email_taken)
        SignUpError.TooManyAttempts -> StringMessage(R.string.auth_error_too_many_attempts)
        SignUpError.Unexpected -> StringMessage(R.string.auth_error_unexpected)
    }
}
