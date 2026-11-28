import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../src/app"
import { SignUpRequest } from "../src/accounts"
import { ErrorResponse } from "../src/errors"
import { SessionResponse } from "../src/sessions"
import { createInMemoryAccountStore } from "./fakes/in-memory-account-store"

const now = new Date("2026-01-01T00:00:00Z")
const buildApp = (cookieSecure = true) =>
  createApp({
    checkDatabase: async () => {},
    accountStore: createInMemoryAccountStore(),
    now: () => now,
    cookieSecure,
  })

const post = (app: ReturnType<typeof buildApp>, body: unknown) =>
  app.request("/accounts", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "log").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe("POST /accounts", () => {
  test("creates the account and returns 201 with the token and the normalised email", async () => {
    const response = await post(buildApp(), { email: "  Ada@Example.COM ", password: "correct horse" })

    expect(response.status).toBe(201)
    const body = SessionResponse.parse(await response.json())
    expect(body.email).toBe("ada@example.com")
    expect(body.token.length).toBeGreaterThan(20)
  })

  test("sets the session cookie with the security attributes", async () => {
    const response = await post(buildApp(), { email: "ada@example.com", password: "correct horse" })

    const body = SessionResponse.parse(await response.json())
    const cookie = response.headers.get("set-cookie") ?? ""
    expect(cookie).toContain(`harness_session=${body.token}`)
    expect(cookie).toContain("HttpOnly")
    expect(cookie).toContain("SameSite=Strict")
    expect(cookie).toContain("Path=/")
    expect(cookie).toContain("Max-Age=2592000")
    expect(cookie).toContain("Secure")
  })

  test("omits Secure when cookieSecure is off", async () => {
    const response = await post(buildApp(false), { email: "ada@example.com", password: "correct horse" })

    expect(response.headers.get("set-cookie")).not.toContain("Secure")
  })

  test("returns 409 email_taken for an existing email in any case", async () => {
    const app = buildApp()
    await post(app, { email: "ada@example.com", password: "correct horse" })

    const response = await post(app, { email: "ADA@example.com", password: "another one1" })

    expect(response.status).toBe(409)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "email_taken" })
  })

  const invalidBodies: ReadonlyArray<readonly [string, unknown]> = [
    ["a malformed email", { email: "not-an-email", password: "correct horse" }],
    ["a password under 8 characters", { email: "ada@example.com", password: "short" }],
    ["a password over 128 characters", { email: "ada@example.com", password: "x".repeat(129) }],
    ["a missing field", { email: "ada@example.com" }],
  ]
  for (const [name, body] of invalidBodies) {
    test(`returns 400 invalid_input for ${name}`, async () => {
      const response = await post(buildApp(), body)

      expect(response.status).toBe(400)
      expect(ErrorResponse.parse(await response.json())).toEqual({ code: "invalid_input" })
    })
  }

  test("returns 400 invalid_input for a body that is not JSON", async () => {
    const response = await buildApp().request("/accounts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{nope",
    })

    expect(response.status).toBe(400)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "invalid_input" })
  })

  test("exports a schema that accepts a valid request", () => {
    expect(SignUpRequest.parse({ email: " A@B.co ", password: "12345678" }).email).toBe("a@b.co")
  })
})
