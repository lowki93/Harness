package com.harness.app.app.auth

/**
 * Screens of the signed-out flow; Sign up and Reset your password are pushed on Log in (D59, D20), Check your email
 * on Log in (it replaces Sign up), Choose a new password on Log in (it replaces Reset your password).
 * Verify it's you (the second factor) is pushed on Log in after the password. Routes carry no data: the code screens read the pending
 * verification, reset or second-factor step from the repository (D26, D20).
 */
internal enum class AuthRoute { LogIn, SignUp, CheckEmail, ForgotPassword, ResetPassword, SecondFactor }
