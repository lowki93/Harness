package com.harness.app.design.formatter

import com.harness.app.R
import com.harness.app.core.model.AuthError
import com.harness.app.core.model.ChangeStatus
import com.harness.app.core.model.CredentialsError
import com.harness.app.design.formatter.AuthErrorFormatter.Context
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.experimental.runners.Enclosed
import org.junit.runner.RunWith

@RunWith(Enclosed::class)
class AuthErrorFormatterTests {

    private companion object {
        /** Every `AuthError` case: a new one must be added to both context maps. */
        const val ALL_AUTH_ERRORS = 17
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
                AuthError.PasskeyRejected to R.string.auth_error_unexpected,
                AuthError.IncorrectCode to R.string.auth_error_unexpected,
                AuthError.CodeExpired to R.string.auth_error_unexpected,
                AuthError.IncorrectPassword to R.string.auth_error_unexpected,
                AuthError.EmailUnchanged to R.string.auth_error_unexpected,
                AuthError.UsernameTaken to R.string.auth_error_unexpected,
                AuthError.AvatarNotUploaded to R.string.auth_error_unexpected,
                AuthError.StorageUnavailable to R.string.auth_error_unexpected,
                AuthError.UnsupportedPhoto to R.string.auth_error_unexpected,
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
                AuthError.PasskeyRejected to R.string.auth_error_unexpected,
                AuthError.IncorrectCode to R.string.auth_error_unexpected,
                AuthError.CodeExpired to R.string.auth_error_unexpected,
                AuthError.IncorrectPassword to R.string.auth_error_unexpected,
                AuthError.EmailUnchanged to R.string.auth_error_unexpected,
                AuthError.UsernameTaken to R.string.auth_error_unexpected,
                AuthError.AvatarNotUploaded to R.string.auth_error_unexpected,
                AuthError.StorageUnavailable to R.string.auth_error_unexpected,
                AuthError.UnsupportedPhoto to R.string.auth_error_unexpected,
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

    class Verify {
        @Test
        fun givenEachAuthError_whenFormattingForVerify_thenUsesItsString() {
            val expectations = mapOf(
                AuthError.IncorrectCode to R.string.auth_error_incorrect_code,
                AuthError.CodeExpired to R.string.auth_error_code_expired,
                AuthError.TooManyAttempts to R.string.auth_error_too_many_attempts,
                AuthError.InvalidInput to R.string.auth_error_unexpected,
                AuthError.EmailTaken to R.string.auth_error_unexpected,
                AuthError.InvalidCredentials to R.string.auth_error_unexpected,
                AuthError.SessionExpired to R.string.auth_error_unexpected,
                AuthError.SignedOut to R.string.auth_error_unexpected,
                AuthError.Transport to R.string.auth_error_unexpected,
                AuthError.Unexpected to R.string.auth_error_unexpected,
                AuthError.PasskeyRejected to R.string.auth_error_unexpected,
                AuthError.IncorrectPassword to R.string.auth_error_unexpected,
                AuthError.EmailUnchanged to R.string.auth_error_unexpected,
                AuthError.UsernameTaken to R.string.auth_error_unexpected,
                AuthError.AvatarNotUploaded to R.string.auth_error_unexpected,
                AuthError.StorageUnavailable to R.string.auth_error_unexpected,
                AuthError.UnsupportedPhoto to R.string.auth_error_unexpected,
            )
            assertEquals(ALL_AUTH_ERRORS, expectations.size)
            for ((error, id) in expectations) {
                assertEquals("$error", StringMessage(id), AuthErrorFormatter.message(error, Context.Verify))
            }
        }

        @Test
        fun givenTheNewStrings_thenBothLanguagesDefineThem() {
            val names = listOf(
                "auth_error_incorrect_code", "auth_error_code_expired", "check_email_title", "check_email_message",
                "check_email_code_label", "check_email_hint", "check_email_verify", "check_email_resend",
                "check_email_resend_countdown", "check_email_countdown_started", "check_email_countdown_ended",
                "check_email_back_prompt", "check_email_back_action",
            )
            for (folder in listOf("values", "values-fr")) {
                val xml = java.io.File("src/main/res/$folder/strings.xml").readText()
                for (name in names) {
                    assertTrue("$folder is missing $name", xml.contains("name=\"$name\""))
                }
            }
        }
    }

    class ChangePassword {
        @Test
        fun givenEachAuthError_whenFormattingForChangePassword_thenUsesItsString() {
            val expectations = mapOf(
                AuthError.IncorrectPassword to R.string.auth_error_incorrect_password,
                AuthError.TooManyAttempts to R.string.auth_error_too_many_attempts,
                AuthError.InvalidInput to R.string.auth_error_unexpected,
                AuthError.EmailTaken to R.string.auth_error_unexpected,
                AuthError.InvalidCredentials to R.string.auth_error_unexpected,
                AuthError.IncorrectCode to R.string.auth_error_unexpected,
                AuthError.CodeExpired to R.string.auth_error_unexpected,
                AuthError.SessionExpired to R.string.auth_error_unexpected,
                AuthError.SignedOut to R.string.auth_error_unexpected,
                AuthError.Transport to R.string.auth_error_unexpected,
                AuthError.Unexpected to R.string.auth_error_unexpected,
                AuthError.PasskeyRejected to R.string.auth_error_unexpected,
                AuthError.EmailUnchanged to R.string.auth_error_unexpected,
                AuthError.UsernameTaken to R.string.auth_error_unexpected,
                AuthError.AvatarNotUploaded to R.string.auth_error_unexpected,
                AuthError.StorageUnavailable to R.string.auth_error_unexpected,
                AuthError.UnsupportedPhoto to R.string.auth_error_unexpected,
            )
            assertEquals(ALL_AUTH_ERRORS, expectations.size)
            for ((error, id) in expectations) {
                assertEquals("$error", StringMessage(id), AuthErrorFormatter.message(error, Context.ChangePassword))
            }
        }
    }

    class ChangeEmail {
        @Test
        fun givenEachAuthError_whenFormattingForChangeEmail_thenUsesItsString() {
            val expectations = mapOf(
                AuthError.IncorrectPassword to R.string.auth_error_incorrect_password,
                AuthError.EmailUnchanged to R.string.auth_error_email_unchanged,
                AuthError.EmailTaken to R.string.auth_error_email_taken,
                AuthError.TooManyAttempts to R.string.auth_error_too_many_attempts,
                AuthError.InvalidInput to R.string.auth_error_unexpected,
                AuthError.Transport to R.string.auth_error_unexpected,
                AuthError.Unexpected to R.string.auth_error_unexpected,
                AuthError.IncorrectCode to R.string.auth_error_unexpected,
            )
            for ((error, id) in expectations) {
                assertEquals("$error", StringMessage(id), AuthErrorFormatter.message(error, Context.ChangeEmail))
            }
        }
    }

    class ConfirmEmail {
        @Test
        fun givenEachAuthError_whenFormattingForConfirmEmail_thenUsesItsString() {
            val expectations = mapOf(
                AuthError.IncorrectCode to R.string.auth_error_incorrect_code,
                AuthError.CodeExpired to R.string.auth_error_code_expired,
                AuthError.TooManyAttempts to R.string.auth_error_too_many_attempts,
                AuthError.EmailTaken to R.string.auth_error_email_taken,
                AuthError.Transport to R.string.auth_error_unexpected,
                AuthError.Unexpected to R.string.auth_error_unexpected,
                AuthError.IncorrectPassword to R.string.auth_error_unexpected,
            )
            for ((error, id) in expectations) {
                assertEquals("$error", StringMessage(id), AuthErrorFormatter.message(error, Context.ConfirmEmail))
            }
        }
    }

    class Profile {
        @Test
        fun givenEachAuthError_whenFormattingForProfile_thenUsesItsString() {
            val expectations = mapOf(
                AuthError.UsernameTaken to R.string.auth_error_username_taken,
                AuthError.TooManyAttempts to R.string.auth_error_too_many_attempts,
                AuthError.InvalidInput to R.string.auth_error_unexpected,
                AuthError.Transport to R.string.auth_error_unexpected,
                AuthError.Unexpected to R.string.auth_error_unexpected,
                AuthError.IncorrectPassword to R.string.auth_error_unexpected,
            )
            for ((error, id) in expectations) {
                assertEquals("$error", StringMessage(id), AuthErrorFormatter.message(error, Context.Profile))
            }
        }

        @Test
        fun givenTheProfileStrings_thenBothLanguagesDefineThem() {
            val names = listOf(
                "auth_error_username_taken", "auth_error_invalid_username", "auth_error_invalid_full_name",
                "signed_in_edit_profile", "profile_title", "back", "profile_username", "profile_username_hint",
                "profile_full_name", "profile_full_name_hint", "profile_save", "profile_avatar_description",
                "profile_card_username",
            )
            for (folder in listOf("values", "values-fr")) {
                val xml = java.io.File("src/main/res/$folder/strings.xml").readText()
                for (name in names) {
                    assertTrue("$folder is missing $name", xml.contains("name=\"$name\""))
                }
            }
        }
    }

    class Photo {
        @Test
        fun givenEachAuthError_whenFormattingForPhoto_thenUsesItsString() {
            val expectations = mapOf(
                AuthError.TooManyAttempts to R.string.auth_error_too_many_attempts,
                AuthError.UnsupportedPhoto to R.string.profile_photo_error_limits,
                AuthError.StorageUnavailable to R.string.profile_photo_error_unavailable,
                AuthError.AvatarNotUploaded to R.string.profile_photo_error_failed,
                AuthError.Transport to R.string.profile_photo_error_failed,
                AuthError.Unexpected to R.string.profile_photo_error_failed,
                AuthError.InvalidInput to R.string.profile_photo_error_failed,
            )
            for ((error, id) in expectations) {
                assertEquals("$error", StringMessage(id), AuthErrorFormatter.message(error, Context.Photo))
            }
        }

        @Test
        fun givenThePhotoStrings_thenBothLanguagesDefineThem() {
            val names = listOf(
                "profile_change_photo", "profile_remove_photo", "profile_photo_uploading", "profile_photo_removing",
                "profile_photo_updated", "profile_photo_removed", "profile_photo_retry", "profile_photo_error_limits",
                "profile_photo_error_unavailable", "profile_photo_error_failed", "profile_remove_photo_title",
                "profile_remove_photo_message",
            )
            for (folder in listOf("values", "values-fr")) {
                val xml = java.io.File("src/main/res/$folder/strings.xml").readText()
                for (name in names) {
                    assertTrue("$folder is missing $name", xml.contains("name=\"$name\""))
                }
            }
        }
    }

    class ChangeStatuses {
        @Test
        fun givenEachChangeStatus_whenFormatting_thenUsesItsString() {
            assertEquals(StringMessage(R.string.change_status_password_changed), AuthErrorFormatter.message(ChangeStatus.PasswordChanged))
            assertEquals(StringMessage(R.string.change_status_email_changed), AuthErrorFormatter.message(ChangeStatus.EmailChanged))
        }

        @Test
        fun givenTheNewStrings_thenBothLanguagesDefineThem() {
            val names = listOf(
                "auth_error_incorrect_password", "auth_error_email_unchanged", "change_status_password_changed",
                "change_status_email_changed", "auth_cancel", "auth_current_password", "auth_new_password",
                "auth_confirm_new_password", "auth_new_email", "signed_in_change_email", "signed_in_change_password",
                "change_password_title", "change_password_submit", "change_email_title", "change_email_submit",
                "confirm_email_title", "confirm_email_message",
            )
            for (folder in listOf("values", "values-fr")) {
                val xml = java.io.File("src/main/res/$folder/strings.xml").readText()
                for (name in names) {
                    assertTrue("$folder is missing $name", xml.contains("name=\"$name\""))
                }
            }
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
                CredentialsError.InvalidUsername to StringMessage(R.string.auth_error_invalid_username, listOf(3, 20)),
                CredentialsError.InvalidFullName to StringMessage(R.string.auth_error_invalid_full_name, listOf(50)),
            )
            for ((error, message) in expectations) {
                assertEquals("$error", message, AuthErrorFormatter.message(error))
            }
        }
    }

    class SecondFactor {
        @Test
        fun givenEachAuthError_whenFormattingForTheSecondFactor_thenUsesItsString() {
            val specific = mapOf(
                AuthError.PasskeyRejected to R.string.auth_error_passkey_rejected,
                AuthError.IncorrectCode to R.string.auth_error_incorrect_code,
                AuthError.CodeExpired to R.string.auth_error_code_expired,
                AuthError.TooManyAttempts to R.string.auth_error_too_many_attempts,
            )
            for ((error, id) in specific) {
                assertEquals("$error", StringMessage(id), AuthErrorFormatter.message(error, Context.SecondFactor))
            }
            for (error in listOf(AuthError.Transport, AuthError.Unexpected, AuthError.SignedOut, AuthError.InvalidInput)) {
                assertEquals("$error", StringMessage(R.string.auth_error_unexpected), AuthErrorFormatter.message(error, Context.SecondFactor))
            }
        }
    }
}
