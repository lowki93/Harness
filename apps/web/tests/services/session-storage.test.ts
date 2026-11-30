import { beforeEach, describe, expect, test, vi } from "vitest"
import { clearStoredEmail, readStoredEmail, saveStoredEmail } from "../../src/services/session-storage"

beforeEach(() => localStorage.clear())

const throwingStorage = () => {
  const fail = () => {
    throw new DOMException("denied", "SecurityError")
  }
  vi.stubGlobal("localStorage", { getItem: fail, setItem: fail, removeItem: fail })
}

describe("session storage", () => {
  test("reads back the saved email", () => {
    saveStoredEmail("ada@example.com")

    expect(readStoredEmail()).toBe("ada@example.com")
  })

  test("reads undefined when nothing is stored", () => {
    expect(readStoredEmail()).toBeUndefined()
  })

  test("reads undefined after the email is cleared", () => {
    saveStoredEmail("ada@example.com")

    clearStoredEmail()

    expect(readStoredEmail()).toBeUndefined()
  })

  test("keeps only the email in localStorage", () => {
    saveStoredEmail("ada@example.com")

    expect(Object.values(localStorage)).toEqual(["ada@example.com"])
  })

  test("reads undefined for an empty stored value", () => {
    localStorage.setItem("harness.email", "")

    expect(readStoredEmail()).toBeUndefined()
  })

  test("does not throw when localStorage is unavailable", () => {
    throwingStorage()

    expect(() => saveStoredEmail("ada@example.com")).not.toThrow()
    expect(readStoredEmail()).toBeUndefined()
    expect(() => clearStoredEmail()).not.toThrow()
  })
})
