package com.harness.app.core.model

/**
 * Why Log in is shown with a message (D58). [SessionExpired] and [UserDeleted] end a session; [PasswordReset] (a reset that opened
 * no session, D10) and [SecondFactorExpired] (the second-factor step ended, AC9, AC10) reach Log in without one.
 */
internal enum class SignOutReason { SessionExpired, UserDeleted, PasswordReset, SecondFactorExpired }
