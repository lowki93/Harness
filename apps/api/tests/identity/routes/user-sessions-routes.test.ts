import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import { PasswordResetResponse, SessionResponse, VerificationRequiredResponse } from "../../../src/identity/routes/auth-routes"
import { UserSessionsResponse } from "../../../src/identity/routes/session-routes"
import { ErrorResponse } from "../../../src/shared/errors"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { codeFrom, createRecordingMailer, postJson } from "../services/support"

const DAY = 24 * 60 * 60 * 1000
const email = "ada@example.com"
const password = "correct horse"
const chromeOnMac =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
const iPhoneApp = "Harness-iOS/1.0 (iPhone)"

const buildApp = () => {
  let current = new Date("2026-01-01T00:00:00Z")
  const recording = createRecordingMailer()
  const app = createApp({
    checkDatabase: async () => {},
    ...createInMemoryRepositories(),
    mailer: recording.mailer,
    now: () => current,
    cookieSecure: true,
    clientAddress: () => "unknown",
  })
  const signUp = async (to: string) => {
    const signedUp = await postJson(app, "/v1/auth/sign-up", { email: to, password })
    return VerificationRequiredResponse.parse(await signedUp.json())
  }
  return {
    app,
    recording,
    advance: (milliseconds: number) => {
      current = new Date(current.getTime() + milliseconds)
    },
    // Signs up and verifies a User (optionally with a User-Agent), answering the opened session token.
    signUpVerified: async (to = email, userAgent?: string) => {
      const { verificationToken } = await signUp(to)
      const response = await app.request("/v1/auth/verify", {
        method: "POST",
        headers: { "content-type": "application/json", ...(userAgent === undefined ? {} : { "user-agent": userAgent }) },
        body: JSON.stringify({ verificationToken, code: codeFrom(recording.sentTo(to).at(-1)) }),
      })
      return SessionResponse.parse(await response.json()).token
    },
    logIn: async (to = email, userAgent?: string) => {
      const response = await app.request("/v1/auth/log-in", {
        method: "POST",
        headers: { "content-type": "application/json", ...(userAgent === undefined ? {} : { "user-agent": userAgent }) },
        body: JSON.stringify({ email: to, password }),
      })
      return SessionResponse.parse(await response.json()).token
    },
    list: async (token: string) => {
      const response = await app.request("/v1/users/me/sessions", { headers: { authorization: `Bearer ${token}` } })
      expect(response.status).toBe(200)
      return UserSessionsResponse.parse(await response.json()).sessions
    },
  }
}

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe("GET /v1/users/me/sessions", () => {
  test("lists the session opened by a Chrome on macOS log in as the current one", async () => {
    const harness = buildApp()
    await harness.signUpVerified()
    const token = await harness.logIn(email, chromeOnMac)

    const sessions = await harness.list(token)

    expect(sessions.find((session) => session.label === "Chrome on macOS")).toMatchObject({
      current: true,
      signedInAt: "2026-01-01T00:00:00.000Z",
      lastActiveAt: "2026-01-01T00:00:00.000Z",
    })
  })

  test("gives a null label to a session opened without a User-Agent", async () => {
    const harness = buildApp()
    const token = await harness.signUpVerified()

    const sessions = await harness.list(token)

    expect(sessions).toHaveLength(1)
    expect(sessions[0]).toMatchObject({ label: null, current: true })
  })

  test("labels sessions opened by email verification from the User-Agent", async () => {
    const harness = buildApp()
    const token = await harness.signUpVerified(email, iPhoneApp)

    expect((await harness.list(token))[0]?.label).toBe("Harness app on iPhone")
  })

  test("labels sessions opened by a password reset confirm from the User-Agent", async () => {
    const harness = buildApp()
    await harness.signUpVerified()
    const requested = await postJson(harness.app, "/v1/auth/password-reset", { email })
    const { resetToken } = PasswordResetResponse.parse(await requested.json())
    const confirmed = await harness.app.request("/v1/auth/password-reset/confirm", {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": "Harness-Android/1.0" },
      body: JSON.stringify({
        resetToken,
        code: codeFrom(harness.recording.sentTo(email).at(-1)),
        newPassword: "battery staple",
      }),
    })
    const token = SessionResponse.parse(await confirmed.json()).token

    expect((await harness.list(token))[0]?.label).toBe("Harness app on Android")
  })

  test("lists only the caller's sessions, current first then the others by last activity", async () => {
    const harness = buildApp()
    await harness.signUpVerified(email, "Harness-Android/1.0")
    await harness.signUpVerified("grace@example.com", chromeOnMac)
    const current = await harness.logIn(email, "Harness-iOS/1.0 (iPad)")
    harness.advance(2 * DAY)
    await harness.logIn(email, chromeOnMac)
    harness.advance(2 * DAY)
    await harness.logIn(email, iPhoneApp)

    const sessions = await harness.list(current)

    expect(sessions.map((session) => session.label)).toEqual([
      "Harness app on iPad",
      "Harness app on iPhone",
      "Chrome on macOS",
      "Harness app on Android",
    ])
    expect(sessions.map((session) => session.current)).toEqual([true, false, false, false])
  })

  test("leaves out a session idle for more than 30 days", async () => {
    const harness = buildApp()
    await harness.signUpVerified(email, chromeOnMac)
    harness.advance(31 * DAY)
    const token = await harness.logIn(email, iPhoneApp)

    const sessions = await harness.list(token)

    expect(sessions.map((session) => session.label)).toEqual(["Harness app on iPhone"])
  })

  test("returns 401 unauthenticated without a session", async () => {
    const harness = buildApp()

    const response = await harness.app.request("/v1/users/me/sessions")

    expect(response.status).toBe(401)
    expect(ErrorResponse.parse(await response.json()).code).toBe("unauthenticated")
  })
})
