import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import { ErrorResponse } from "../../../src/shared/errors"
import { CurrentUserResponse } from "../../../src/identity/routes/user-routes"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { createRecordingMailer, signUpVerified } from "../services/support"

const DAY = 24 * 60 * 60 * 1000

const setup = () => {
  let current = new Date("2026-01-01T00:00:00Z")
  const recording = createRecordingMailer()
  const app = createApp({
    checkDatabase: async () => {},
    ...createInMemoryRepositories(),
    mailer: recording.mailer,
    now: () => current,
    appBaseUrl: "https://harness.example.com",
    cookieSecure: true,
    clientAddress: () => "unknown",
  })
  return {
    app,
    recording,
    advance: (milliseconds: number) => {
      current = new Date(current.getTime() + milliseconds)
    },
  }
}

const signUp = (context: ReturnType<typeof setup>) => signUpVerified(context.app, context.recording)

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe("GET /v1/users/me", () => {
  test("returns 200 with the email for a Bearer token", async () => {
    const context = setup()
    const { app } = context
    const { token } = await signUp(context)

    const response = await app.request("/v1/users/me", { headers: { authorization: `Bearer ${token}` } })

    expect(response.status).toBe(200)
    expect(CurrentUserResponse.parse(await response.json())).toEqual({ email: "ada@example.com", username: null, fullName: null, avatarUrl: null })
  })

  test("returns 200 with the email for the session cookie", async () => {
    const context = setup()
    const { app } = context
    const { token } = await signUp(context)

    const response = await app.request("/v1/users/me", { headers: { cookie: `harness_session=${token}` } })

    expect(response.status).toBe(200)
    expect(CurrentUserResponse.parse(await response.json())).toEqual({ email: "ada@example.com", username: null, fullName: null, avatarUrl: null })
  })

  test("returns 401 unauthenticated with no credentials or an unknown token", async () => {
    const { app } = setup()

    const none = await app.request("/v1/users/me")
    const unknown = await app.request("/v1/users/me", { headers: { authorization: "Bearer nope" } })

    for (const response of [none, unknown]) {
      expect(response.status).toBe(401)
      expect(ErrorResponse.parse(await response.json())).toEqual({ code: "unauthenticated" })
    }
  })

  test("renews the cookie once a day and not in between", async () => {
    const context = setup()
    const { app, advance } = context
    const { token } = await signUp(context)
    const headers = { cookie: `harness_session=${token}` }

    advance(DAY / 2)
    const sameDay = await app.request("/v1/users/me", { headers })
    advance(DAY / 2)
    const nextDay = await app.request("/v1/users/me", { headers })

    expect(sameDay.headers.get("set-cookie")).toBeNull()
    const renewed = nextDay.headers.get("set-cookie") ?? ""
    expect(renewed).toContain(`harness_session=${token}`)
    expect(renewed).toContain("Max-Age=2592000")
  })

  test("stays valid when used within 30 days of the last use", async () => {
    const context = setup()
    const { app, advance } = context
    const { token } = await signUp(context)

    advance(29 * DAY)
    expect((await app.request("/v1/users/me", { headers: { authorization: `Bearer ${token}` } })).status).toBe(200)
    advance(29 * DAY)
    expect((await app.request("/v1/users/me", { headers: { authorization: `Bearer ${token}` } })).status).toBe(200)
  })

  test("returns 401 session_expired after more than 30 days without use", async () => {
    const context = setup()
    const { app, advance } = context
    const { token } = await signUp(context)

    advance(31 * DAY)
    const response = await app.request("/v1/users/me", { headers: { authorization: `Bearer ${token}` } })

    expect(response.status).toBe(401)
    expect(ErrorResponse.parse(await response.json())).toEqual({ code: "session_expired" })
  })
})

describe("GET /v1/users/me with two users", () => {
  const signUpAs = (context: ReturnType<typeof setup>, email: string) =>
    signUpVerified(context.app, context.recording, email)

  test("returns each user's own email for its own token", async () => {
    const context = setup()
    const { app } = context
    const userA = await signUpAs(context, "ada@example.com")
    const userB = await signUpAs(context, "grace@example.com")

    const forB = await app.request("/v1/users/me", { headers: { authorization: `Bearer ${userB.token}` } })
    const forA = await app.request("/v1/users/me", { headers: { cookie: `harness_session=${userA.token}` } })

    expect(CurrentUserResponse.parse(await forB.json())).toEqual({ email: "grace@example.com", username: null, fullName: null, avatarUrl: null })
    expect(CurrentUserResponse.parse(await forA.json())).toEqual({ email: "ada@example.com", username: null, fullName: null, avatarUrl: null })
  })
})
