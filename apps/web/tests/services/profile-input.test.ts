import { describe, expect, test } from "vitest"
import { initials, normalizeProfile, validateFullName, validateUsername } from "../../src/services/profile-input"

describe("validateUsername", () => {
  test("accepts a blank username, which clears it", () => {
    expect(validateUsername("")).toBeUndefined()
    expect(validateUsername("   ")).toBeUndefined()
  })

  test("accepts 3 to 20 characters of a-z, 0-9, - and _ in any case", () => {
    expect(validateUsername("Kevin_B")).toBeUndefined()
    expect(validateUsername("a-b")).toBeUndefined()
    expect(validateUsername("a".repeat(20))).toBeUndefined()
  })

  test("rejects fewer than 3 or more than 20 characters", () => {
    expect(validateUsername("ab")).toBe("usernameLength")
    expect(validateUsername("a".repeat(21))).toBe("usernameLength")
  })

  test("rejects a character outside a-z, 0-9, - and _", () => {
    expect(validateUsername("ada.l")).toBe("usernameCharacters")
    expect(validateUsername("ada l")).toBe("usernameCharacters")
    expect(validateUsername("adé")).toBe("usernameCharacters")
  })
})

describe("validateFullName", () => {
  test("accepts blank, accents and any script up to 50 characters", () => {
    expect(validateFullName("")).toBeUndefined()
    expect(validateFullName("Zoë Ångström")).toBeUndefined()
    expect(validateFullName("日".repeat(50))).toBeUndefined()
  })

  test("counts code points, so 50 emoji are accepted and 51 are not", () => {
    expect(validateFullName("😀".repeat(50))).toBeUndefined()
    expect(validateFullName("😀".repeat(51))).toBe("fullNameLength")
  })

  test("ignores surrounding spaces when counting", () => {
    expect(validateFullName(`  ${"a".repeat(50)}  `)).toBeUndefined()
  })
})

describe("normalizeProfile", () => {
  test("lowercases and trims the username and trims the full name", () => {
    expect(normalizeProfile({ username: "  Kevin_B ", fullName: "  Ada  Lovelace " })).toEqual({
      username: "kevin_b",
      fullName: "Ada  Lovelace",
    })
  })

  test("turns blank fields into null", () => {
    expect(normalizeProfile({ username: "  ", fullName: "" })).toEqual({ username: null, fullName: null })
  })
})

describe("initials", () => {
  test("uses the first letters of the first two words of the full name", () => {
    expect(initials({ fullName: "ada lovelace king", username: "ada", email: "x@y.z" })).toBe("AL")
  })

  test("uses one letter for a one-word full name", () => {
    expect(initials({ fullName: "Ada", username: null, email: "x@y.z" })).toBe("A")
  })

  test("falls back to the username, then the email", () => {
    expect(initials({ fullName: null, username: "kevin_b", email: "x@y.z" })).toBe("K")
    expect(initials({ fullName: null, username: null, email: "ada@example.com" })).toBe("A")
  })

  test("keeps a whole emoji or accented letter", () => {
    expect(initials({ fullName: "émile 😀", username: null, email: "x@y.z" })).toBe("É😀")
  })
})
