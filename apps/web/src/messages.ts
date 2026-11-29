import { HttpError } from "./requests/errors"

export const sessionExpiredMessage = "Your session has expired, please log in again"

const genericMessage = "Something went wrong, try again later"

// Maps a failed log-in or sign-up call to its English copy by error code (D10, D13, D24, D28).
export const authErrorMessage = (error: unknown) => {
  if (!(error instanceof HttpError)) return genericMessage
  switch (error.code) {
    case "email_taken":
      return "An account already exists with this email"
    case "unauthenticated":
      return "Incorrect email or password"
    case "too_many_attempts":
      return "Too many attempts, try again later"
    case "invalid_input":
      return "Enter a valid email address and a password of 8 to 128 characters"
    case "session_expired":
    case undefined:
      return genericMessage
    default:
      return error.code satisfies never
  }
}
