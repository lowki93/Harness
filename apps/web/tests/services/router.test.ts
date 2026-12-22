import { describe, expect, test } from "vitest"
import { navigate, resolveRoute } from "../../src/services/router"

describe("resolveRoute", () => {
  test("sends a signed-out visitor of the signed-in page to /login", () => {
    expect(resolveRoute("/", false, false, false)).toBe("/login")
  })

  test("sends a signed-out visitor of an unknown path to /login", () => {
    expect(resolveRoute("/anything/else", false, false, false)).toBe("/login")
  })

  test("keeps a signed-out visitor on /login and on /signup", () => {
    expect(resolveRoute("/login", false, false, false)).toBe("/login")
    expect(resolveRoute("/signup", false, false, false)).toBe("/signup")
  })

  test("sends a signed-in user on / to /notifications, the landing page", () => {
    expect(resolveRoute("/", true, false, false)).toBe("/notifications")
  })

  test("sends a signed-in user on /login, /signup or an unknown path to /notifications", () => {
    expect(resolveRoute("/login", true, false, false)).toBe("/notifications")
    expect(resolveRoute("/signup", true, false, false)).toBe("/notifications")
    expect(resolveRoute("/nope", true, false, false)).toBe("/notifications")
  })

  test.each(["/activities", "/activities/new", "/notifications", "/settings", "/settings/notifications"] as const)("keeps a signed-in user on %s", (path) => {
    expect(resolveRoute(path, true, false, false)).toBe(path)
  })

  test.each(["/activities", "/activities/new", "/notifications", "/settings", "/settings/notifications"])("sends a signed-out visitor of %s to /login", (path) => {
    expect(resolveRoute(path, false, false, false)).toBe("/login")
  })
})

describe("resolveRoute with a pending verification", () => {
  test("keeps a signed-out visitor with a pending verification on /verify", () => {
    expect(resolveRoute("/verify", false, true, false)).toBe("/verify")
  })

  test("sends a signed-out visitor without a pending verification (refresh) from /verify to /login", () => {
    expect(resolveRoute("/verify", false, false, false)).toBe("/login")
  })

  test("lets a visitor with a pending verification go back to /login or /signup", () => {
    expect(resolveRoute("/login", false, true, false)).toBe("/login")
    expect(resolveRoute("/signup", false, true, false)).toBe("/signup")
  })

  test("sends a signed-in user on /verify to /notifications", () => {
    expect(resolveRoute("/verify", true, true, false)).toBe("/notifications")
    expect(resolveRoute("/verify", true, false, false)).toBe("/notifications")
  })
})

describe("resolveRoute for the account pages", () => {
  test.each(["/account/password", "/account/email", "/account/delete", "/account/devices", "/account/security", "/account/security/passkeys", "/account/security/passkeys/new"] as const)("keeps a signed-in user on %s", (path) => {
    expect(resolveRoute(path, true, false, false)).toBe(path)
  })

  test.each(["/account/password", "/account/email", "/account/delete", "/account/security", "/account/security/passkeys", "/account/security/passkeys/new", "/account/email/verify"])("sends a signed-out visitor of %s to /login", (path) => {
    expect(resolveRoute(path, false, false, false)).toBe("/login")
    expect(resolveRoute(path, false, false, true)).toBe("/login")
  })

  test("sends a signed-in user on the old /account/passkeys/new to /notifications", () => {
    expect(resolveRoute("/account/passkeys/new", true, false, false)).toBe("/notifications")
  })

  test("keeps a signed-in user with a pending email change on /account/email/verify", () => {
    expect(resolveRoute("/account/email/verify", true, false, true)).toBe("/account/email/verify")
  })

  test("sends a signed-in user without a pending email change (refresh) from /account/email/verify to /notifications", () => {
    expect(resolveRoute("/account/email/verify", true, false, false)).toBe("/notifications")
  })

  test("sends a signed-in user on /account or an unknown account path to /notifications", () => {
    expect(resolveRoute("/account", true, false, false)).toBe("/notifications")
    expect(resolveRoute("/account/other", true, false, true)).toBe("/notifications")
  })
})

describe("resolveRoute for the password reset pages", () => {
  test("keeps a signed-out visitor on /password-reset, pending reset or not", () => {
    expect(resolveRoute("/password-reset", false, false, false, false)).toBe("/password-reset")
    expect(resolveRoute("/password-reset", false, false, false, true)).toBe("/password-reset")
  })

  test("keeps a signed-out visitor with a pending reset on /password-reset/confirm", () => {
    expect(resolveRoute("/password-reset/confirm", false, false, false, true)).toBe("/password-reset/confirm")
  })

  test("sends a signed-out visitor without a pending reset (refresh) from /password-reset/confirm to /login", () => {
    expect(resolveRoute("/password-reset/confirm", false, false, false, false)).toBe("/login")
  })

  test.each(["/password-reset", "/password-reset/confirm"])("sends a signed-in user on %s to /notifications", (path) => {
    expect(resolveRoute(path, true, false, false, true)).toBe("/notifications")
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

    navigate("/settings", { replace: true })

    expect(window.location.pathname).toBe("/settings")
    expect(window.history.length).toBe(length)
  })
})

describe("resolveRoute for the devices page", () => {
  test("sends a signed-out visitor of /account/devices to /login", () => {
    expect(resolveRoute("/account/devices", false, false, false)).toBe("/login")
  })
})

describe("resolveRoute for the profile page", () => {
  test("keeps a signed-in user on /account/profile", () => {
    expect(resolveRoute("/account/profile", true, false, false)).toBe("/account/profile")
  })

  test("sends a signed-out visitor of /account/profile to /login", () => {
    expect(resolveRoute("/account/profile", false, false, false)).toBe("/login")
  })
})

describe("resolveRoute with a code link", () => {
  test.each(["/code-link/verify", "/code-link/reset", "/code-link/email-change"] as const)("always allows %s, signed in or out", (path) => {
    expect(resolveRoute(path, false, false, false)).toBe(path)
    expect(resolveRoute(path, true, false, false)).toBe(path)
  })

  test("sends an unknown code-link flow to the usual fallback", () => {
    expect(resolveRoute("/code-link/other", false, false, false)).toBe("/login")
    expect(resolveRoute("/code-link/other", true, false, false)).toBe("/notifications")
  })
})

describe("resolveRoute with a pending second factor", () => {
  test("keeps a signed-out visitor with a pending second factor on /second-factor", () => {
    expect(resolveRoute("/second-factor", false, false, false, false, true)).toBe("/second-factor")
  })

  test("sends a signed-out visitor without a pending second factor from /second-factor to /login", () => {
    expect(resolveRoute("/second-factor", false, false, false)).toBe("/login")
  })

  test("sends a signed-in user from /second-factor to /notifications", () => {
    expect(resolveRoute("/second-factor", true, false, false, false, true)).toBe("/notifications")
  })

  test.each([true, false])("always allows /second-factor/mobile, signed in: %s", (signedIn) => {
    expect(resolveRoute("/second-factor/mobile", signedIn, false, false)).toBe("/second-factor/mobile")
  })
})
