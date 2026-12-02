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

    /** The stored session expired on the server (shows the expired message). */
    data object SessionExpired : AuthError()

    /** No session, or the server rejected it for another reason (back to Log in silently). */
    data object SignedOut : AuthError()

    /** The server could not be reached; the stored session is kept. */
    data object Transport : AuthError()

    data object Unexpected : AuthError()
}
