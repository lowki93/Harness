import { HttpError } from "./requests/errors"

export const sessionExpiredMessage = "Your session has expired, please log in again"

export const emptyLogInMessage = "Enter your email and password"

const genericMessage = "Something went wrong, try again later"

const messageFor = (error: unknown, invalidInputMessage: string) => {
  if (!(error instanceof HttpError)) return genericMessage
  switch (error.code) {
    case "email_taken":
      return "An account already exists with this email"
    case "unauthenticated":
      return "Incorrect email or password"
    case "too_many_attempts":
      return "Too many attempts, try again later"
    case "invalid_input":
      return invalidInputMessage
    case "session_expired":
    case "internal_error":
    case undefined:
      return genericMessage
    default:
      return error.code satisfies never
  }
}

// Maps a failed log-in call to its English copy by error code; it never reveals the sign-up password rule (D10, D32).
export const logInErrorMessage = (error: unknown) => messageFor(error, emptyLogInMessage)

// Maps a failed sign-up call to its English copy by error code (D13, D24, D28).
export const signUpErrorMessage = (error: unknown) =>
  messageFor(error, "Enter a valid email address and a password of 8 to 128 characters")
