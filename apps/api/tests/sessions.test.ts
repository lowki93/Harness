import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../src/app"
import { ErrorResponse } from "../src/errors"
import { MeResponse } from "../src/me"
import { SessionResponse } from "../src/sessions"
import { createInMemoryAccountStore } from "./fakes/in-memory-account-store"

const buildApp = () =>
  createApp({
    checkDatabase: async () => {},
    accountStore: createInMemoryAccountStore(),
    now: () => new Date("2026-01-01T00:00:00Z"),
    cookieSecure: true,
  })
type App = ReturnType<typeof buildApp>

const json = (body: unknown) => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
})

const signUp = async (app: App) => {
  const response = await app.request("/accounts", json({ email: "ada@example.com", password: "correct horse" }))
  return SessionResponse.parse(await response.json())
}

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "log").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe("POST /sessions", () => {
  test("returns 200 with a token and the cookie for the right password, email in any case", async () => {
    const app = buildApp()
    await signUp(app)

    const response = await app.request("/sessions", json({ email: " ADA@example.com ", password: "correct horse" }))

    expect(response.status).toBe(200)
    const body = SessionResponse.parse(await response.json())
    expect(body.email).toBe("ada@example.com")
    const cookie = response.headers.get("set-cookie") ?? ""
    expect(cookie).toContain(`harness_session=${body.token}`)
    expect(cookie).toContain("HttpOnly")
    expect(cookie).toContain("SameSite=Strict")
    expect(cookie).toContain("Max-Age=2592000")
  })

  test("returns the same 401 unauthenticated body for a wrong password and an unknown email", async () => {
    const app = buildApp()
    await signUp(app)

    const wrongPassword = await app.request("/sessions", json({ email: "ada@example.com", password: "wrong horse" }))
    const unknownEmail = await app.request("/sessions", json({ email: "nobody@example.com", password: "correct horse" }))

    expect(wrongPassword.status).toBe(401)
    expect(unknownEmail.status).toBe(401)
    const first = await wrongPassword.text()
    expect(ErrorResponse.parse(JSON.parse(first))).toEqual({ code: "unauthenticated" })
    expect(await unknownEmail.text()).toBe(first)
    expect(wrongPassword.headers.get("set-cookie")).toBeNull()
  })

  test("accepts a short password so wrong credentials get 401, not 400", async () => {
    const response = await buildApp().request("/sessions", json({ email: "ada@example.com", password: "x" }))

    expect(response.status).toBe(401)
  })

  const invalidBodies: ReadonlyArray<readonly [string, unknown]> = [
    ["an empty password", { email: "ada@example.com", password: "" }],
    ["a password over 128 characters", { email: "ada@example.com", password: "x".repeat(129) }],
    ["a missing email", { password: "correct horse" }],
  ]
  for (const [name, body] of invalidBodies) {
    test(`returns 400 invalid_input for ${name}`, async () => {
      const response = await buildApp().request("/sessions", json(body))

      expect(response.status).toBe(400)
      expect(ErrorResponse.parse(await response.json())).toEqual({ code: "invalid_input" })
    })
  }
})

describe("DELETE /sessions/current", () => {
  test("returns 204, clears the cookie and revokes the token", async () => {
    const app = buildApp()
    const { token } = await signUp(app)

    const response = await app.request("/sessions/current", {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
    })

    expect(response.status).toBe(204)
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0")
    const after = await app.request("/me", { headers: { authorization: `Bearer ${token}` } })
    expect(after.status).toBe(401)
    expect(ErrorResponse.parse(await after.json())).toEqual({ code: "unauthenticated" })
  })

  test("accepts the cookie and leaves another session of the same account valid", async () => {
    const app = buildApp()
    const first = await signUp(app)
    const loginResponse = await app.request("/sessions", json({ email: "ada@example.com", password: "correct horse" }))
    const second = SessionResponse.parse(await loginResponse.json())

    const response = await app.request("/sessions/current", {
      method: "DELETE",
      headers: { cookie: `harness_session=${first.token}` },
    })

    expect(response.status).toBe(204)
    const other = await app.request("/me", { headers: { authorization: `Bearer ${second.token}` } })
    expect(other.status).toBe(200)
    expect(MeResponse.parse(await other.json())).toEqual({ email: "ada@example.com" })
  })

  test("returns 401 unauthenticated without a session", async () => {
    const response = await buildApp().request("/sessions/current", { method: "DELETE" })

    expect(response.status).toBe(401)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "unauthenticated" })
  })
})
