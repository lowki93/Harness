package com.harness.app.app.auth

/**
 * Screens of the signed-out flow; Sign up is pushed on Log in (D59), Check your email on Log in (it replaces Sign up).
 * Routes carry no data: the code screen reads the pending verification from the repository (D26).
 */
internal enum class AuthRoute { LogIn, SignUp, CheckEmail }
