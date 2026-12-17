import { beforeEach, describe, expect, test } from "vitest"
import { beginAuthorization, checkReturn, hasReturn } from "../../src/services/strava-authorization"

const authorizeUrl = "https://www.strava.com/oauth/authorize?client_id=1&scope=read"

const storedState = () => sessionStorage.getItem("harness.strava-state")

describe("beginAuthorization", () => {
  beforeEach(() => sessionStorage.clear())

  test("keeps a random state in sessionStorage and returns the authorize URL carrying it", () => {
    const url = beginAuthorization(authorizeUrl)

    const state = storedState()
    expect(state).toBeTruthy()
    expect(url).toBe(`${authorizeUrl}&state=${encodeURIComponent(state ?? "")}`)
  })

  test("uses a different state each time", () => {
    beginAuthorization(authorizeUrl)
    const first = storedState()
    beginAuthorization(authorizeUrl)

    expect(storedState()).not.toBe(first)
  })
})

describe("checkReturn", () => {
  beforeEach(() => sessionStorage.clear())

  test("is none when the query carries no Strava parameter", () => {
    expect(checkReturn("")).toEqual({ kind: "none" })
    expect(checkReturn("?foo=bar")).toEqual({ kind: "none" })
  })

  test("is granted with the code and scope when the state matches", () => {
    sessionStorage.setItem("harness.strava-state", "s1")

    expect(checkReturn("?state=s1&code=abc&scope=read,activity:write")).toEqual({ kind: "granted", code: "abc", scope: "read,activity:write" })
  })

  test("forgets the state once checked, so a replay is cancelled", () => {
    sessionStorage.setItem("harness.strava-state", "s1")
    checkReturn("?state=s1&code=abc&scope=read")

    expect(checkReturn("?state=s1&code=abc&scope=read")).toEqual({ kind: "cancelled" })
    expect(storedState()).toBeNull()
  })

  test("is cancelled when the state does not match", () => {
    sessionStorage.setItem("harness.strava-state", "s1")

    expect(checkReturn("?state=other&code=abc&scope=read")).toEqual({ kind: "cancelled" })
  })

  test("is cancelled when the return has no state", () => {
    sessionStorage.setItem("harness.strava-state", "s1")

    expect(checkReturn("?code=abc&scope=read")).toEqual({ kind: "cancelled" })
  })

  test("is cancelled when nothing was stored", () => {
    expect(checkReturn("?state=s1&code=abc&scope=read")).toEqual({ kind: "cancelled" })
  })

  test("is cancelled on error=access_denied", () => {
    sessionStorage.setItem("harness.strava-state", "s1")

    expect(checkReturn("?state=s1&error=access_denied")).toEqual({ kind: "cancelled" })
  })

  test("is cancelled when the code or scope is missing", () => {
    sessionStorage.setItem("harness.strava-state", "s1")

    expect(checkReturn("?state=s1&code=abc")).toEqual({ kind: "cancelled" })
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
