import { describe, expect, test } from "vitest"
import { apiErrorMessage, passkeyAddCancelledMessage, passkeyNameMessage, passkeyLimitMessage, passkeyRegistrationExpiredMessage, avatarMessage, passwordChangedMessage, passkeyPromptFailedMessage, secondFactorExpiredMessage, credentialsMessage, photoMessage, profileMessage, userDeletedMessage, activityInputMessage } from "../../src/services/messages"
import { HttpError, TransportError } from "../../src/services/requests/errors"

describe("credentialsMessage", () => {
  test.each([
    ["missingEmail", "Enter your email"],
    ["missingPassword", "Enter your password"],
    ["invalidEmail", "Enter a valid email address"],
    ["invalidPassword", "Password must be 8 to 128 characters"],
    ["passwordsDiffer", "Passwords do not match"],
  ] as const)("%s reads %s", (error, message) => {
    expect(credentialsMessage(error)).toBe(message)
  })
})

describe("profileMessage", () => {
  test.each([
    ["usernameLength", "Username must be 3 to 20 characters"],
    ["usernameCharacters", "Username can only use a–z, 0–9, - and _"],
    ["fullNameLength", "Full name can be up to 50 characters"],
  ] as const)("%s reads %s", (error, message) => {
    expect(profileMessage(error)).toBe(message)
  })
})

describe("apiErrorMessage", () => {
  test("username_taken reads That username's taken", () => {
    expect(apiErrorMessage(new HttpError(409, "username_taken"), "updateProfile")).toBe("That username's taken")
  })

  test("invalid_input on the profile page is the generic message", () => {
    expect(apiErrorMessage(new HttpError(400, "invalid_input"), "updateProfile")).toBe("Something went wrong, try again later")
  })

  test("invalid_input on the devices page is the generic message", () => {
    expect(apiErrorMessage(new HttpError(400, "invalid_input"), "devices")).toBe("Something went wrong, try again later")
  })

  test("invalid_input depends on the context", () => {
    const error = new HttpError(400, "invalid_input")

    expect(apiErrorMessage(error, "logIn")).toBe("Enter your email and password")
    expect(apiErrorMessage(error, "signUp")).toBe("Enter a valid email address and a password of 8 to 128 characters")
  })

  test.each([
    ["email_taken", "An account already exists with this email"],
    ["unauthenticated", "Incorrect email or password"],
    ["too_many_attempts", "Too many attempts, try again later"],
    ["incorrect_password", "Incorrect password"],
    ["email_unchanged", "This is already your email"],
    ["internal_error", "Something went wrong, try again later"],
    ["username_taken", "That username's taken"],
    ["avatar_not_uploaded", "Something went wrong, try again later"],
    ["storage_unavailable", "Something went wrong, try again later"],
    ["strava_not_connected", "Your Strava connection has ended. Connect again."],
    ["strava_unavailable", "Strava is unavailable right now. Try again."],
    ["strava_connection_ended", "Your Strava connection has ended. Connect again."],
    ["strava_scope_missing", "Harness needs permission to read and create your activities."],
    ["passkey_rejected", "This passkey was not accepted. Try again."],
    ["passkey_limit_reached", "You have reached the limit of 10 passkeys."],
  ] as const)("%s reads %s in both contexts", (code, message) => {
    const error = new HttpError(400, code)

    expect(apiErrorMessage(error, "logIn")).toBe(message)
    expect(apiErrorMessage(error, "signUp")).toBe(message)
  })

  test.each([
    ["incorrect_code", "Incorrect code"],
    ["code_expired", "This code has expired, send a new one"],
    ["too_many_attempts", "Too many attempts, try again later"],
    ["invalid_input", "Something went wrong, try again later"],
    ["unauthenticated", "Something went wrong, try again later"],
  ] as const)("%s reads %s in the verify context", (code, message) => {
    expect(apiErrorMessage(new HttpError(400, code), "verify")).toBe(message)
  })

  test("a transport failure reads as generic in the verify context", () => {
    expect(apiErrorMessage(new TransportError(new Error("down")), "verify")).toBe("Something went wrong, try again later")
  })

  test("an unknown code or a transport failure reads as generic", () => {
    expect(apiErrorMessage(new HttpError(500), "logIn")).toBe("Something went wrong, try again later")
    expect(apiErrorMessage(new TransportError(new Error("down")), "signUp")).toBe("Something went wrong, try again later")
  })
})

describe("apiErrorMessage in the account contexts", () => {
  const accountContexts = ["changePassword", "changeEmail", "confirmEmail", "deleteUser"] as const

  test.each(accountContexts)("%s keeps the copy of each account error code", (context) => {
    expect(apiErrorMessage(new HttpError(403, "incorrect_password"), context)).toBe("Incorrect password")
    expect(apiErrorMessage(new HttpError(400, "email_unchanged"), context)).toBe("This is already your email")
    expect(apiErrorMessage(new HttpError(409, "email_taken"), context)).toBe("An account already exists with this email")
    expect(apiErrorMessage(new HttpError(400, "incorrect_code"), context)).toBe("Incorrect code")
    expect(apiErrorMessage(new HttpError(400, "code_expired"), context)).toBe("This code has expired, send a new one")
    expect(apiErrorMessage(new HttpError(429, "too_many_attempts"), context)).toBe("Too many attempts, try again later")
  })

  test.each(accountContexts)("%s reads invalid_input and a session 401 as generic", (context) => {
    expect(apiErrorMessage(new HttpError(400, "invalid_input"), context)).toBe("Something went wrong, try again later")
    expect(apiErrorMessage(new HttpError(401, "unauthenticated"), context)).toBe("Something went wrong, try again later")
  })

  test.each(accountContexts)("%s reads a transport failure as generic", (context) => {
    expect(apiErrorMessage(new TransportError(new Error("down")), context)).toBe("Something went wrong, try again later")
  })
})

describe("apiErrorMessage in the password reset contexts", () => {
  const resetContexts = ["forgotPassword", "resetPassword"] as const

  test.each(resetContexts)("%s keeps the copy of the code and throttle errors", (context) => {
    expect(apiErrorMessage(new HttpError(400, "incorrect_code"), context)).toBe("Incorrect code")
    expect(apiErrorMessage(new HttpError(400, "code_expired"), context)).toBe("This code has expired, send a new one")
    expect(apiErrorMessage(new HttpError(429, "too_many_attempts"), context)).toBe("Too many attempts, try again later")
  })

  test.each(resetContexts)("%s reads invalid_input and a transport failure as generic", (context) => {
    expect(apiErrorMessage(new HttpError(400, "invalid_input"), context)).toBe("Something went wrong, try again later")
    expect(apiErrorMessage(new TransportError(new Error("down")), context)).toBe("Something went wrong, try again later")
  })
})

describe("userDeletedMessage", () => {
  test("tells the user the account was deleted", () => {
    expect(userDeletedMessage).toBe("Your account was deleted.")
  })
})

describe("photoMessage", () => {
  test.each([
    ["photoType", "Choose a JPEG, PNG or WebP photo"],
    ["photoSize", "Photos can be up to 5 MB"],
  ] as const)("%s reads %s", (error, message) => {
    expect(photoMessage(error)).toBe(message)
  })
})

describe("avatarMessage", () => {
  test("says Too many attempts on a 429", () => {
    expect(avatarMessage(new HttpError(429, "too_many_attempts"))).toBe("Too many attempts, try again later")
  })

  test.each([
    new HttpError(400, "avatar_not_uploaded"),
    new HttpError(503, "storage_unavailable"),
    new HttpError(403),
    new TransportError(new TypeError("offline")),
  ])("asks to try again for %s", (error) => {
    expect(avatarMessage(error)).toBe("Couldn't update your photo, try again")
  })
})

describe("activityInputMessage", () => {
  test.each([
    ["name", "Enter a name."],
    ["sport", "Choose a sport."],
    ["start", "Enter a start date and time."],
    ["startFuture", "Start can't be in the future."],
    ["duration", "Enter a duration greater than zero, like 0:45:00."],
    ["distance", "Enter the distance in km, like 8.4."],
    ["distanceNegative", "Distance can't be negative."],
    ["nameLength", "Name can be up to 255 characters."],
    ["descriptionLength", "Description can be up to 2000 characters."],
  ] as const)("maps %s to its copy", (error, message) => {
    expect(activityInputMessage(error)).toBe(message)
  })
})

describe("second-factor messages", () => {
  test("a wrong code reads Incorrect code", () => {
    expect(apiErrorMessage(new HttpError(400, "incorrect_code"), "secondFactor")).toBe("Incorrect code")
  })

  test("a rejected passkey asks to try again", () => {
    expect(apiErrorMessage(new HttpError(400, "passkey_rejected"), "secondFactor")).toBe("This passkey was not accepted. Try again.")
  })

  test("invalid_input is the generic message", () => {
    expect(apiErrorMessage(new HttpError(400, "invalid_input"), "secondFactor")).toBe("Something went wrong, try again later")
  })

  test("the fixed notices read in plain English", () => {
    expect(secondFactorExpiredMessage).toBe("Your sign-in timed out. Log in again.")
    expect(passwordChangedMessage).toBe("Your password was changed. Log in to continue.")
    expect(passkeyPromptFailedMessage).toBe("The passkey prompt was cancelled or failed. Try again, or ask for a code by email.")
  })
})

describe("passkey management copy", () => {
  test("a cancelled registration prompt asks to try again", () => {
    expect(passkeyAddCancelledMessage).toBe("The passkey prompt was cancelled or failed. Try again.")
  })

  test("the limit message names the limit from the API", () => {
    expect(passkeyLimitMessage(10)).toBe("You have reached the limit of 10 passkeys. Remove one to add another.")
  })

  test("an expired registration asks for the password again", () => {
    expect(passkeyRegistrationExpiredMessage).toBe("This took too long. Enter your password to start again.")
    expect(apiErrorMessage(new HttpError(400, "code_expired"), "passkeys")).toBe(passkeyRegistrationExpiredMessage)
  })

  test.each([
    ["incorrect_password", "Incorrect password"],
    ["too_many_attempts", "Too many attempts, try again later"],
    ["passkey_limit_reached", "You have reached the limit of 10 passkeys."],
    ["passkey_rejected", "This passkey was not accepted. Try again."],
    ["invalid_input", "Something went wrong, try again later"],
  ] as const)("%s reads %s while managing passkeys", (code, message) => {
    expect(apiErrorMessage(new HttpError(400, code), "passkeys")).toBe(message)
  })
})

describe("passkeyNameMessage", () => {
  test.each([
    ["missing", "Enter a name for this passkey"],
    ["length", "Name can be up to 64 characters"],
  ] as const)("%s reads %s", (problem, message) => {
    expect(passkeyNameMessage(problem)).toBe(message)
  })
})
