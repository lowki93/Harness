package com.harness.app.core.model

/** Why the app ended the session by itself, shown once on Log in (D58). [UserDeleted] follows a deleted account (D12). */
internal enum class SignOutReason { SessionExpired, UserDeleted }
