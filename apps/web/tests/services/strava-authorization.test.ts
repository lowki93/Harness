import { beforeEach, describe, expect, test } from "vitest"
import { beginAuthorization, checkReturn, forgetState, hasReturn } from "../../src/services/strava-authorization"

const authorizeUrl = "https://www.strava.com/oauth/authorize?client_id=1&scope=read"

const ada = "ada@example.com"
const saveState = (state: string, email = ada) => sessionStorage.setItem("harness.strava-state", JSON.stringify({ state, email }))
const storedState = () => {
  const raw = sessionStorage.getItem("harness.strava-state")
  return raw === null ? null : (JSON.parse(raw) as { state: string }).state
}

describe("beginAuthorization", () => {
  beforeEach(() => sessionStorage.clear())

  test("keeps a random state in sessionStorage and returns the authorize URL carrying it", () => {
    const url = beginAuthorization(authorizeUrl, ada)

    const state = storedState()
    expect(state).toBeTruthy()
    expect(url).toBe(`${authorizeUrl}&state=${encodeURIComponent(state ?? "")}`)
  })

  test("adds the state to an authorize URL that has no query yet", () => {
    const url = beginAuthorization("https://www.strava.com/oauth/authorize", ada)

    expect(url).toBe(`https://www.strava.com/oauth/authorize?state=${encodeURIComponent(storedState() ?? "")}`)
  })

  test("uses a different state each time", () => {
    beginAuthorization(authorizeUrl, ada)
    const first = storedState()
    beginAuthorization(authorizeUrl, ada)

    expect(storedState()).not.toBe(first)
  })
})

describe("checkReturn", () => {
  beforeEach(() => sessionStorage.clear())

  test("is none when the query carries no Strava parameter", () => {
    expect(checkReturn("", ada)).toEqual({ kind: "none" })
    expect(checkReturn("?foo=bar", ada)).toEqual({ kind: "none" })
  })

  test("is granted with the code and scope when the state matches", () => {
    saveState("s1")

    expect(checkReturn("?state=s1&code=abc&scope=read,activity:write", ada)).toEqual({ kind: "granted", code: "abc", scope: "read,activity:write" })
  })

  test("forgets the state once checked, so a replay is cancelled", () => {
    saveState("s1")
    checkReturn("?state=s1&code=abc&scope=read", ada)

    expect(checkReturn("?state=s1&code=abc&scope=read", ada)).toEqual({ kind: "cancelled" })
    expect(storedState()).toBeNull()
  })

  test("is cancelled when the state does not match", () => {
    saveState("s1")

    expect(checkReturn("?state=other&code=abc&scope=read", ada)).toEqual({ kind: "cancelled" })
  })

  test("is cancelled when the state was saved for another user", () => {
    saveState("s1", "ada@example.com")

    expect(checkReturn("?state=s1&code=abc&scope=read", "bob@example.com")).toEqual({ kind: "cancelled" })
  })

  test("is cancelled when the return has no state", () => {
    saveState("s1")

    expect(checkReturn("?code=abc&scope=read", ada)).toEqual({ kind: "cancelled" })
  })

  test("is cancelled when nothing was stored", () => {
    expect(checkReturn("?state=s1&code=abc&scope=read", ada)).toEqual({ kind: "cancelled" })
  })

  test("is cancelled on error=access_denied", () => {
    saveState("s1")

    expect(checkReturn("?state=s1&error=access_denied", ada)).toEqual({ kind: "cancelled" })
  })

  test("is cancelled when the code or scope is missing", () => {
    saveState("s1")

    expect(checkReturn("?state=s1&code=abc", ada)).toEqual({ kind: "cancelled" })
  })
})

describe("forgetState", () => {
  test("drops the pending state", () => {
    saveState("s1")
    forgetState()

    expect(storedState()).toBeNull()
  })
})

describe("hasReturn", () => {
  test.each(["?state=s", "?code=c", "?error=access_denied"])("is true for %s", (search) => {
    expect(hasReturn(search)).toBe(true)
  })

  test.each(["", "?foo=bar"])("is false for %j", (search) => {
    expect(hasReturn(search)).toBe(false)
  })
})
