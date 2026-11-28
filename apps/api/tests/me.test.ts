import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../src/app"
import { ErrorResponse } from "../src/errors"
import { MeResponse } from "../src/me"
import { SessionResponse } from "../src/sessions"
import { createInMemoryAccountStore } from "./fakes/in-memory-account-store"

const DAY = 24 * 60 * 60 * 1000

const setup = () => {
  let current = new Date("2026-01-01T00:00:00Z")
  const app = createApp({
    checkDatabase: async () => {},
    accountStore: createInMemoryAccountStore(),
    now: () => current,
    cookieSecure: true,
  })
  return {
    app,
    advance: (milliseconds: number) => {
      current = new Date(current.getTime() + milliseconds)
    },
  }
}

const signUp = async (app: ReturnType<typeof setup>["app"]) => {
  const response = await app.request("/accounts", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "ada@example.com", password: "correct horse" }),
  })
  return SessionResponse.parse(await response.json())
}

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "log").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe("GET /me", () => {
  test("returns 200 with the email for a Bearer token", async () => {
    const { app } = setup()
    const { token } = await signUp(app)

    const response = await app.request("/me", { headers: { authorization: `Bearer ${token}` } })

    expect(response.status).toBe(200)
    expect(MeResponse.parse(await response.json())).toEqual({ email: "ada@example.com" })
  })

  test("returns 200 with the email for the session cookie", async () => {
    const { app } = setup()
    const { token } = await signUp(app)

    const response = await app.request("/me", { headers: { cookie: `harness_session=${token}` } })

    expect(response.status).toBe(200)
    expect(MeResponse.parse(await response.json())).toEqual({ email: "ada@example.com" })
  })

  test("returns 401 unauthenticated with no credentials or an unknown token", async () => {
    const { app } = setup()

    const none = await app.request("/me")
    const unknown = await app.request("/me", { headers: { authorization: "Bearer nope" } })

    for (const response of [none, unknown]) {
      expect(response.status).toBe(401)
      expect(ErrorResponse.parse(await response.json())).toEqual({ code: "unauthenticated" })
    }
  })

  test("renews the cookie once a day and not in between", async () => {
    const { app, advance } = setup()
    const { token } = await signUp(app)
    const headers = { cookie: `harness_session=${token}` }

    advance(DAY / 2)
    const sameDay = await app.request("/me", { headers })
    advance(DAY / 2)
    const nextDay = await app.request("/me", { headers })

    expect(sameDay.headers.get("set-cookie")).toBeNull()
    const renewed = nextDay.headers.get("set-cookie") ?? ""
    expect(renewed).toContain(`harness_session=${token}`)
    expect(renewed).toContain("Max-Age=2592000")
  })

  test("stays valid when used within 30 days of the last use", async () => {
    const { app, advance } = setup()
    const { token } = await signUp(app)

    advance(29 * DAY)
    expect((await app.request("/me", { headers: { authorization: `Bearer ${token}` } })).status).toBe(200)
    advance(29 * DAY)
    expect((await app.request("/me", { headers: { authorization: `Bearer ${token}` } })).status).toBe(200)
  })

  test("returns 401 session_expired after more than 30 days without use", async () => {
    const { app, advance } = setup()
    const { token } = await signUp(app)

    advance(31 * DAY)
    const response = await app.request("/me", { headers: { authorization: `Bearer ${token}` } })

    expect(response.status).toBe(401)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "session_expired" })
  })
})

describe("GET /me with two accounts", () => {
  const signUpAs = async (app: ReturnType<typeof setup>["app"], email: string) => {
    const response = await app.request("/accounts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: "correct horse" }),
    })
    return SessionResponse.parse(await response.json())
  }

  test("returns each account's own email for its own token", async () => {
    const { app } = setup()
    const accountA = await signUpAs(app, "ada@example.com")
    const accountB = await signUpAs(app, "grace@example.com")

    const forB = await app.request("/me", { headers: { authorization: `Bearer ${accountB.token}` } })
    const forA = await app.request("/me", { headers: { cookie: `harness_session=${accountA.token}` } })

    expect(MeResponse.parse(await forB.json())).toEqual({ email: "grace@example.com" })
    expect(MeResponse.parse(await forA.json())).toEqual({ email: "ada@example.com" })
  })
})
