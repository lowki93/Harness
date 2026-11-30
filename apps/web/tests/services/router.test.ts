import { describe, expect, test } from "vitest"
import { navigate, resolveRoute } from "../../src/services/router"

describe("resolveRoute", () => {
  test("sends a signed-out visitor of the signed-in page to /login", () => {
    expect(resolveRoute("/", false)).toBe("/login")
  })

  test("sends a signed-out visitor of an unknown path to /login", () => {
    expect(resolveRoute("/anything/else", false)).toBe("/login")
  })

  test("keeps a signed-out visitor on /login and on /signup", () => {
    expect(resolveRoute("/login", false)).toBe("/login")
    expect(resolveRoute("/signup", false)).toBe("/signup")
  })

  test("keeps a signed-in user on /", () => {
    expect(resolveRoute("/", true)).toBe("/")
  })

  test("sends a signed-in user on /login, /signup or an unknown path to /", () => {
    expect(resolveRoute("/login", true)).toBe("/")
    expect(resolveRoute("/signup", true)).toBe("/")
    expect(resolveRoute("/nope", true)).toBe("/")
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
