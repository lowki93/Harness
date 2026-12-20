import type { CredentialsError } from "./credentials-error"
import type { ActivityError } from "./activity-input"
import type { PhotoError } from "./photo-file"
import type { ProfileError } from "./profile-input"
import { HttpError } from "./requests/errors"

export type AuthContext = "logIn" | "signUp" | "verify" | "changePassword" | "changeEmail" | "deleteUser" | "confirmEmail" | "forgotPassword" | "resetPassword" | "secondFactor" | "passkeys" | "devices" | "updateProfile" | "notifications" | "strava"

export const sessionExpiredMessage = "Your session has expired, please log in again"

export const secondFactorExpiredMessage = "Your sign-in timed out. Log in again."

export const passwordChangedMessage = "Your password was changed. Log in to continue."

export const passkeyPromptFailedMessage = "The passkey prompt was cancelled or failed. Try again, or ask for a code by email."

export const passkeyAddCancelledMessage = "The passkey prompt was cancelled or failed. Try again."

// The registration challenge lives 5 minutes (D25): past that the User confirms the password again.
export const passkeyRegistrationExpiredMessage = "This took too long. Enter your password to start again."

// The name is 1–64 characters once trimmed (T1 contract).
export const passkeyNameMessage = (problem: "missing" | "length") =>
  problem === "missing" ? "Enter a name for this passkey" : "Name can be up to 64 characters"

export const passkeyLimitMessage = (limit: number) => `You have reached the limit of ${limit} passkeys. Remove one to add another.`

export const mobileSecondFactorExpiredMessage = "Your sign-in timed out. Go back to the app and log in again."

export const missingMobileTokenMessage = "This link is missing its sign-in token. Go back to the app and try again."

export const userDeletedMessage = "Your account was deleted."

// The email link opened in a new tab: the code went to the tab that asked for it, or there is none (D9, D11).
export const codeSentToOtherTabMessage = "Code sent to your other Harness tab. Switch back to it."

export const codeLinkFallbackMessage = "Open this link on the device where you asked for the code, or type the code there."

export const stravaCancelledMessage = "Strava connection cancelled."
export const stravaEndedMessage = "Your Strava connection has ended. Connect again."

const genericMessage = "Something went wrong, try again later"

const invalidInputMessage = (context: AuthContext) => {
  switch (context) {
    case "logIn":
      return "Enter your email and password"
    case "signUp":
      return "Enter a valid email address and a password of 8 to 128 characters"
    case "verify":
    case "changePassword":
    case "deleteUser":
    case "changeEmail":
    case "confirmEmail":
    case "forgotPassword":
    case "resetPassword":
    case "secondFactor":
    case "passkeys":
    case "devices":
    case "updateProfile":
    case "notifications":
    case "strava":
      return genericMessage
    default:
      return context satisfies never
  }
}

// Maps a failed call to its English copy by error code. Log-in never reveals the sign-up password rule (D10, D32).
export const apiErrorMessage = (error: unknown, context: AuthContext) => {
  if (!(error instanceof HttpError)) return genericMessage
  switch (error.code) {
    case "email_taken":
      return "An account already exists with this email"
    case "unauthenticated":
      // On verify and the account contexts a 401 drops the session and never shows (D25, D16).
      return context === "logIn" || context === "signUp" ? "Incorrect email or password" : genericMessage
    case "incorrect_code":
      return "Incorrect code"
    case "code_expired":
      return context === "passkeys" ? passkeyRegistrationExpiredMessage : "This code has expired, send a new one"
    case "incorrect_password":
      return "Incorrect password"
    case "email_unchanged":
      return "This is already your email"
    case "username_taken":
      return "That username's taken"
    case "too_many_attempts":
      return "Too many attempts, try again later"
    case "invalid_input":
      return invalidInputMessage(context)
    case "strava_unavailable":
      return "Strava is unavailable right now. Try again."
    case "strava_connection_ended":
    case "strava_not_connected":
      return stravaEndedMessage
    case "strava_scope_missing":
      return "Harness needs permission to read and create your activities."
    case "passkey_rejected":
      return "This passkey was not accepted. Try again."
    case "passkey_limit_reached":
      return "You have reached the limit of 10 passkeys."
    case "session_expired":
    case "avatar_not_uploaded":
    case "storage_unavailable":
    case "internal_error":
    case undefined:
      return genericMessage
    default:
      return error.code satisfies never
  }
}

// Maps a local validation failure to its English copy (D32).
export const credentialsMessage = (error: CredentialsError) => {
  switch (error) {
    case "missingEmail":
      return "Enter your email"
    case "missingPassword":
      return "Enter your password"
    case "invalidEmail":
      return "Enter a valid email address"
    case "invalidPassword":
      return "Password must be 8 to 128 characters"
    case "passwordsDiffer":
      return "Passwords do not match"
    default:
      return error satisfies never
  }
}

// Maps a local profile rule failure to its English copy (D8, D9).
export const profileMessage = (error: ProfileError) => {
  switch (error) {
    case "usernameLength":
      return "Username must be 3 to 20 characters"
    case "usernameCharacters":
      return "Username can only use a–z, 0–9, - and _"
    case "fullNameLength":
      return "Full name can be up to 50 characters"
    default:
      return error satisfies never
  }
}

// Maps a local photo rule failure to its English copy (AC17).
export const photoMessage = (error: PhotoError) => {
  switch (error) {
    case "photoType":
      return "Choose a JPEG, PNG or WebP photo"
    case "photoSize":
      return "Photos can be up to 5 MB"
    default:
      return error satisfies never
  }
}

// A failed upload or removal: the throttle has its own copy, every other failure asks to try again (AC19, AC22).
export const avatarMessage = (error: unknown) =>
  error instanceof HttpError && error.code === "too_many_attempts"
    ? "Too many attempts, try again later"
    : "Couldn't update your photo, try again"

// Maps a local Add activity rule failure to its English copy (D13).
export const activityInputMessage = (error: ActivityError) => {
  switch (error) {
    case "name":
      return "Enter a name."
    case "sport":
      return "Choose a sport."
    case "start":
      return "Enter a start date and time."
    case "startFuture":
      return "Start can't be in the future."
    case "duration":
      return "Enter a duration greater than zero, like 0:45:00."
    case "distance":
      return "Enter the distance in km, like 8.4."
    case "distanceNegative":
      return "Distance can't be negative."
    case "nameLength":
      return "Name can be up to 255 characters."
    case "descriptionLength":
      return "Description can be up to 2000 characters."
    default:
      return error satisfies never
  }
}
