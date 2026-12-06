package com.harness.app.core.model

/** Why the typed credentials cannot be sent, found on the device before any request. */
internal enum class CredentialsError { MissingEmail, MissingPassword, InvalidEmail, InvalidPassword, PasswordsDiffer, InvalidUsername, InvalidFullName }
