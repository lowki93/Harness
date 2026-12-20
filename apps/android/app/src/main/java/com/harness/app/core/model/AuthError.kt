package com.harness.app.core.model

/**
 * Domain failures of the auth and user calls; view models expose them as is; `AuthErrorFormatter` turns them into copy.
 * Thrown by network services and repositories, which never expose `ApiError` (D56).
 */
internal sealed class AuthError : Exception() {
    data object InvalidInput : AuthError()
    data object EmailTaken : AuthError()
    data object InvalidCredentials : AuthError()
    data object TooManyAttempts : AuthError()

    /** The verification code is wrong (shown under the code boxes). */
    data object IncorrectCode : AuthError()

    /** The code is expired or burnt by wrong attempts: a new one must be sent. */
    data object CodeExpired : AuthError()

    /** The current password typed to confirm a change is wrong (shown under that field). */
    data object IncorrectPassword : AuthError()

    /** The username is held by someone else or reserved; the API answers both the same way (D11, AC4). */
    data object UsernameTaken : AuthError()

    /** The server could not find the uploaded photo, or it is not an accepted one: the upload failed (AC19). */
    data object AvatarNotUploaded : AuthError()

    /** Photo storage is not configured or reachable on the server. */
    data object StorageUnavailable : AuthError()

    /** The picked file cannot be decoded as an image, or is over the 5 MB limit (AC17). Never sent to the server. */
    data object UnsupportedPhoto : AuthError()

    /** The new email is the one the account already has (shown under the email field). */
    data object EmailUnchanged : AuthError()

    /** The passkey was cancelled or refused in the browser, or the browser could not be opened: try again or use the email code. */
    data object PasskeyRejected : AuthError()

    /** The stored session expired on the server (shows the expired message). */
    data object SessionExpired : AuthError()

    /** No session, or the server rejected it for another reason (back to Log in silently). */
    data object SignedOut : AuthError()

    /** The server could not be reached; the stored session is kept. */
    data object Transport : AuthError()

    data object Unexpected : AuthError()
}
