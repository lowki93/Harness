package com.harness.app.design.formatter

import com.harness.app.R
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.ChangeStatus
import com.harness.app.core.model.CredentialsError
import com.harness.app.core.model.FullName
import com.harness.app.core.model.Password
import com.harness.app.core.model.Username

/** Turns the error models of the account screens into localized string resources (D52). */
internal object AuthErrorFormatter {

    /** Screen the error is shown on; `InvalidInput` reads differently on each. */
    enum class Context { LogIn, SignUp, Verify, SecondFactor, ChangePassword, ChangeEmail, ConfirmEmail, Devices, Profile, Photo }

    /** Errors that cannot happen on the screen (an expired session while signing up) read as unexpected. */
    fun message(error: AuthError, context: Context): StringMessage = StringMessage(
        when (context) {
            Context.LogIn -> when (error) {
                AuthError.InvalidInput -> R.string.auth_error_missing_input
                AuthError.InvalidCredentials -> R.string.auth_error_incorrect_credentials
                AuthError.TooManyAttempts -> R.string.auth_error_too_many_attempts
                AuthError.SessionExpired -> R.string.auth_error_session_expired
                AuthError.EmailTaken, AuthError.SignedOut, AuthError.Transport, AuthError.Unexpected,
                AuthError.IncorrectCode, AuthError.CodeExpired, AuthError.IncorrectPassword, AuthError.EmailUnchanged,
                AuthError.UsernameTaken, AuthError.AvatarNotUploaded, AuthError.StorageUnavailable,
                AuthError.UnsupportedPhoto, AuthError.PasskeyRejected -> R.string.auth_error_unexpected
            }
            Context.SignUp -> when (error) {
                AuthError.InvalidInput -> R.string.auth_error_sign_up_invalid_input
                AuthError.EmailTaken -> R.string.auth_error_email_taken
                AuthError.TooManyAttempts -> R.string.auth_error_too_many_attempts
                AuthError.InvalidCredentials, AuthError.SessionExpired, AuthError.SignedOut,
                AuthError.Transport, AuthError.Unexpected, AuthError.IncorrectCode, AuthError.CodeExpired,
                AuthError.IncorrectPassword, AuthError.EmailUnchanged, AuthError.UsernameTaken, AuthError.AvatarNotUploaded, AuthError.StorageUnavailable,
                AuthError.UnsupportedPhoto, AuthError.PasskeyRejected -> R.string.auth_error_unexpected
            }
            Context.Verify -> when (error) {
                AuthError.IncorrectCode -> R.string.auth_error_incorrect_code
                AuthError.CodeExpired -> R.string.auth_error_code_expired
                AuthError.TooManyAttempts -> R.string.auth_error_too_many_attempts
                AuthError.InvalidInput, AuthError.EmailTaken, AuthError.InvalidCredentials, AuthError.SessionExpired,
                AuthError.SignedOut, AuthError.Transport, AuthError.Unexpected, AuthError.IncorrectPassword,
                AuthError.EmailUnchanged, AuthError.UsernameTaken, AuthError.AvatarNotUploaded, AuthError.StorageUnavailable,
                AuthError.UnsupportedPhoto, AuthError.PasskeyRejected -> R.string.auth_error_unexpected
            }
            Context.SecondFactor -> when (error) {
                AuthError.PasskeyRejected -> R.string.auth_error_passkey_rejected
                AuthError.IncorrectCode -> R.string.auth_error_incorrect_code
                AuthError.CodeExpired -> R.string.auth_error_code_expired
                AuthError.TooManyAttempts -> R.string.auth_error_too_many_attempts
                else -> R.string.auth_error_unexpected
            }
            Context.ChangePassword -> when (error) {
                AuthError.IncorrectPassword -> R.string.auth_error_incorrect_password
                AuthError.TooManyAttempts -> R.string.auth_error_too_many_attempts
                else -> R.string.auth_error_unexpected
            }
            Context.ChangeEmail -> when (error) {
                AuthError.IncorrectPassword -> R.string.auth_error_incorrect_password
                AuthError.EmailUnchanged -> R.string.auth_error_email_unchanged
                AuthError.EmailTaken -> R.string.auth_error_email_taken
                AuthError.TooManyAttempts -> R.string.auth_error_too_many_attempts
                else -> R.string.auth_error_unexpected
            }
            Context.ConfirmEmail -> when (error) {
                AuthError.IncorrectCode -> R.string.auth_error_incorrect_code
                AuthError.CodeExpired -> R.string.auth_error_code_expired
                AuthError.TooManyAttempts -> R.string.auth_error_too_many_attempts
                AuthError.EmailTaken -> R.string.auth_error_email_taken
                else -> R.string.auth_error_unexpected
            }
            Context.Profile -> when (error) {
                AuthError.UsernameTaken -> R.string.auth_error_username_taken
                AuthError.TooManyAttempts -> R.string.auth_error_too_many_attempts
                else -> R.string.auth_error_unexpected
            }
            Context.Photo -> when (error) {
                AuthError.TooManyAttempts -> R.string.auth_error_too_many_attempts
                AuthError.UnsupportedPhoto -> R.string.profile_photo_error_limits
                AuthError.StorageUnavailable -> R.string.profile_photo_error_unavailable
                else -> R.string.profile_photo_error_failed
            }
            Context.Devices -> when (error) {
                AuthError.TooManyAttempts -> R.string.auth_error_too_many_attempts
                else -> R.string.auth_error_unexpected
            }
        },
    )

    fun message(status: ChangeStatus): StringMessage = StringMessage(
        when (status) {
            ChangeStatus.PasswordChanged -> R.string.change_status_password_changed
            ChangeStatus.EmailChanged -> R.string.change_status_email_changed
        },
    )

    fun message(error: CredentialsError): StringMessage = when (error) {
        CredentialsError.MissingEmail -> StringMessage(R.string.auth_error_missing_email)
        CredentialsError.MissingPassword -> StringMessage(R.string.auth_error_missing_password)
        CredentialsError.InvalidEmail -> StringMessage(R.string.auth_error_invalid_email)
        CredentialsError.InvalidPassword -> StringMessage(
            R.string.auth_error_invalid_password,
            listOf(Password.MINIMUM_LENGTH, Password.MAXIMUM_LENGTH),
        )
        CredentialsError.PasswordsDiffer -> StringMessage(R.string.auth_error_passwords_differ)
        CredentialsError.InvalidUsername -> StringMessage(
            R.string.auth_error_invalid_username,
            listOf(Username.MINIMUM_LENGTH, Username.MAXIMUM_LENGTH),
        )
        CredentialsError.InvalidFullName -> StringMessage(R.string.auth_error_invalid_full_name, listOf(FullName.MAXIMUM_LENGTH))
    }
}
