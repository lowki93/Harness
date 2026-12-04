import { describe, expect, test } from "vitest"
import { navigate, resolveRoute } from "../../src/services/router"

describe("resolveRoute", () => {
  test("sends a signed-out visitor of the signed-in page to /login", () => {
    expect(resolveRoute("/", false, false)).toBe("/login")
  })

  test("sends a signed-out visitor of an unknown path to /login", () => {
    expect(resolveRoute("/anything/else", false, false)).toBe("/login")
  })

  test("keeps a signed-out visitor on /login and on /signup", () => {
    expect(resolveRoute("/login", false, false)).toBe("/login")
    expect(resolveRoute("/signup", false, false)).toBe("/signup")
  })

  test("keeps a signed-in user on /", () => {
    expect(resolveRoute("/", true, false)).toBe("/")
  })

  test("sends a signed-in user on /login, /signup or an unknown path to /", () => {
    expect(resolveRoute("/login", true, false)).toBe("/")
    expect(resolveRoute("/signup", true, false)).toBe("/")
    expect(resolveRoute("/nope", true, false)).toBe("/")
  })
})

describe("resolveRoute with a pending verification", () => {
  test("keeps a signed-out visitor with a pending verification on /verify", () => {
    expect(resolveRoute("/verify", false, true)).toBe("/verify")
  })

  test("sends a signed-out visitor without a pending verification (refresh) from /verify to /login", () => {
    expect(resolveRoute("/verify", false, false)).toBe("/login")
  })

  test("lets a visitor with a pending verification go back to /login or /signup", () => {
    expect(resolveRoute("/login", false, true)).toBe("/login")
    expect(resolveRoute("/signup", false, true)).toBe("/signup")
  })

  test("sends a signed-in user on /verify to /", () => {
    expect(resolveRoute("/verify", true, true)).toBe("/")
    expect(resolveRoute("/verify", true, false)).toBe("/")
  })
})

describe("navigate", () => {
  test("pushes a new history entry for the path", () => {
    window.history.replaceState(null, "", "/login")

    navigate("/signup")

    expect(window.location.pathname).toBe("/signup")
    window.history.back()
  })

  test("replaces the current entry when asked", () => {
    window.history.replaceState(null, "", "/login")
    const length = window.history.length

    navigate("/", { replace: true })

    expect(window.location.pathname).toBe("/")
    expect(window.history.length).toBe(length)
  })
})
