package com.harness.app.core.services.network

import com.harness.app.core.model.AuthError

/** The one mapping from request failures to domain errors, shared by the network services (D56). */
internal fun ApiError.toAuthError(): AuthError = when (this) {
    is ApiError.Transport -> AuthError.Transport
    is ApiError.HttpStatus if errorCode == "invalid_input" -> AuthError.InvalidInput
    is ApiError.HttpStatus if errorCode == "email_taken" -> AuthError.EmailTaken
    is ApiError.HttpStatus if errorCode == "too_many_attempts" -> AuthError.TooManyAttempts
    is ApiError.HttpStatus if errorCode == "incorrect_code" -> AuthError.IncorrectCode
    is ApiError.HttpStatus if errorCode == "code_expired" -> AuthError.CodeExpired
    is ApiError.HttpStatus if errorCode == "passkey_rejected" -> AuthError.PasskeyRejected
    is ApiError.HttpStatus if errorCode == "incorrect_password" -> AuthError.IncorrectPassword
    is ApiError.HttpStatus if errorCode == "email_unchanged" -> AuthError.EmailUnchanged
    is ApiError.HttpStatus if errorCode == "username_taken" -> AuthError.UsernameTaken
    is ApiError.HttpStatus if errorCode == "avatar_not_uploaded" -> AuthError.AvatarNotUploaded
    is ApiError.HttpStatus if errorCode == "storage_unavailable" -> AuthError.StorageUnavailable
    is ApiError.HttpStatus if errorCode == "unauthenticated" -> AuthError.InvalidCredentials
    is ApiError.HttpStatus if errorCode == "session_expired" -> AuthError.SessionExpired
    is ApiError.HttpStatus, ApiError.InvalidUrl -> AuthError.Unexpected
}

/** Like [toAuthError], except any other 401 means the stored session is no longer valid: for every route behind a session. */
internal fun ApiError.toSessionError(): AuthError = when (this) {
    is ApiError.HttpStatus if code == 401 && errorCode == "session_expired" -> AuthError.SessionExpired
    is ApiError.HttpStatus if code == 401 -> AuthError.SignedOut
    else -> toAuthError()
}
