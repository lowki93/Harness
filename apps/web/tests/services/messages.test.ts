import { describe, expect, test } from "vitest"
import { apiErrorMessage, credentialsMessage } from "../../src/services/messages"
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

describe("apiErrorMessage", () => {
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
