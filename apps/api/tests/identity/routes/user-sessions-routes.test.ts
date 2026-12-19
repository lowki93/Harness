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
    appBaseUrl: "https://harness.example.com",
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
    post: (path: string, token?: string) =>
      app.request(path, { method: "POST", headers: token === undefined ? {} : { authorization: `Bearer ${token}` } }),
    me: (token: string) => app.request("/v1/users/me", { headers: { authorization: `Bearer ${token}` } }),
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

describe("POST /v1/users/me/sessions/{id}/log-out", () => {
  const otherSessionOf = async (harness: ReturnType<typeof buildApp>, current: string) => {
    const other = await harness.logIn(email, chromeOnMac)
    const sessions = await harness.list(current)
    const target = sessions.find((session) => !session.current)
    return { other, id: target?.id ?? "" }
  }

  test("ends another session of the caller: its token gets 401 unauthenticated and the current one still works", async () => {
    const harness = buildApp()
    const current = await harness.signUpVerified()
    const { other, id } = await otherSessionOf(harness, current)

    const response = await harness.post(`/v1/users/me/sessions/${id}/log-out`, current)

    expect(response.status).toBe(204)
    const revoked = await harness.me(other)
    expect(revoked.status).toBe(401)
    expect(ErrorResponse.parse(await revoked.json()).code).toBe("unauthenticated")
    expect((await harness.me(current)).status).toBe(200)
    expect(harness.recording.sent).toHaveLength(1)
  })

  test("answers 204 and leaves another User's session working", async () => {
    const harness = buildApp()
    const current = await harness.signUpVerified()
    const strangerToken = await harness.signUpVerified("grace@example.com")
    const strangerId = (await harness.list(strangerToken))[0]?.id ?? ""

    const response = await harness.post(`/v1/users/me/sessions/${strangerId}/log-out`, current)

    expect(response.status).toBe(204)
    expect((await harness.me(strangerToken)).status).toBe(200)
  })

  test("answers 204 for an unknown id and for an already ended one", async () => {
    const harness = buildApp()
    const current = await harness.signUpVerified()
    const { id } = await otherSessionOf(harness, current)
    await harness.post(`/v1/users/me/sessions/${id}/log-out`, current)

    const again = await harness.post(`/v1/users/me/sessions/${id}/log-out`, current)
    const unknown = await harness.post(`/v1/users/me/sessions/${crypto.randomUUID()}/log-out`, current)

    expect(again.status).toBe(204)
    expect(unknown.status).toBe(204)
  })

  test("returns 400 invalid_input for a malformed id", async () => {
    const harness = buildApp()
    const current = await harness.signUpVerified()

    const response = await harness.post("/v1/users/me/sessions/not-a-uuid/log-out", current)

    expect(response.status).toBe(400)
    expect(ErrorResponse.parse(await response.json()).code).toBe("invalid_input")
  })

  test("ends the current session and clears the cookie when the id is the caller's own", async () => {
    const harness = buildApp()
    const current = await harness.signUpVerified()
    const id = (await harness.list(current))[0]?.id ?? ""

    const response = await harness.post(`/v1/users/me/sessions/${id}/log-out`, current)

    expect(response.status).toBe(204)
    expect(response.headers.get("set-cookie") ?? "").toContain("Max-Age=0")
    expect((await harness.me(current)).status).toBe(401)
  })

  test("returns 401 unauthenticated without a session", async () => {
    const harness = buildApp()

    const response = await harness.post(`/v1/users/me/sessions/${crypto.randomUUID()}/log-out`)

    expect(response.status).toBe(401)
    expect(ErrorResponse.parse(await response.json()).code).toBe("unauthenticated")
  })

  test("logs user_session_revoked with ids only when a session was deleted, and nothing when none was", async () => {
    const harness = buildApp()
    const current = await harness.signUpVerified()
    const { id } = await otherSessionOf(harness, current)
    const userId = ((await (await harness.me(current)).json()) as { id?: string }).id
    logged.mockClear()

    await harness.post(`/v1/users/me/sessions/${id}/log-out`, current)
    await harness.post(`/v1/users/me/sessions/${id}/log-out`, current)

    // The notifications context logs its own notification_created and notifications_event_published lines (covered by its own tests).
    const lines = logged.mock.calls.map((call) => String(call[0])).filter((line) => !line.includes("notification_created") && !line.includes("notifications_event_published"))
    expect(lines).toHaveLength(1)
    const entry = JSON.parse(lines[0] ?? "")
    expect(entry).toMatchObject({ message: "user_session_revoked", session_id: id })
    expect(Object.keys(entry).sort()).toEqual(
      ["environment", "level", "message", "service_name", "service_revision", "session_id", "user_id"].sort(),
    )
    if (userId !== undefined) expect(entry.user_id).toBe(userId)
    expect(lines.join("\n")).not.toContain(email)
    expect(lines.join("\n")).not.toContain("Chrome")
  })
})

describe("POST /v1/users/me/sessions/log-out-others", () => {
  test("ends every other session, keeps the current one listed and working", async () => {
    const harness = buildApp()
    const current = await harness.signUpVerified()
    const second = await harness.logIn(email, chromeOnMac)
    const third = await harness.logIn(email, iPhoneApp)

    const response = await harness.post("/v1/users/me/sessions/log-out-others", current)

    expect(response.status).toBe(204)
    const sessions = await harness.list(current)
    expect(sessions).toHaveLength(1)
    expect(sessions[0]?.current).toBe(true)
    expect((await harness.me(second)).status).toBe(401)
    expect((await harness.me(third)).status).toBe(401)
    expect(harness.recording.sent).toHaveLength(1)
  })

  test("answers 204 when there is no other session", async () => {
    const harness = buildApp()
    const current = await harness.signUpVerified()

    const response = await harness.post("/v1/users/me/sessions/log-out-others", current)

    expect(response.status).toBe(204)
    expect((await harness.me(current)).status).toBe(200)
  })

  test("leaves another User's sessions alone", async () => {
    const harness = buildApp()
    const current = await harness.signUpVerified()
    const strangerToken = await harness.signUpVerified("grace@example.com")

    await harness.post("/v1/users/me/sessions/log-out-others", current)

    expect((await harness.me(strangerToken)).status).toBe(200)
  })

  test("returns 401 unauthenticated without a session", async () => {
    const harness = buildApp()

    const response = await harness.post("/v1/users/me/sessions/log-out-others")

    expect(response.status).toBe(401)
    expect(ErrorResponse.parse(await response.json()).code).toBe("unauthenticated")
  })

  test("logs other_user_sessions_revoked with the user id and the count only", async () => {
    const harness = buildApp()
    const current = await harness.signUpVerified()
    await harness.logIn(email, chromeOnMac)
    await harness.logIn(email, iPhoneApp)
    logged.mockClear()

    await harness.post("/v1/users/me/sessions/log-out-others", current)

    // The notifications context logs its own notification_created and notifications_event_published lines (covered by its own tests).
    const lines = logged.mock.calls.map((call) => String(call[0])).filter((line) => !line.includes("notification_created") && !line.includes("notifications_event_published"))
    expect(lines).toHaveLength(1)
    const entry = JSON.parse(lines[0] ?? "")
    expect(entry).toMatchObject({ message: "other_user_sessions_revoked", count: "2" })
    expect(Object.keys(entry).sort()).toEqual(
      ["count", "environment", "level", "message", "service_name", "service_revision", "user_id"].sort(),
    )
    expect(lines.join("\n")).not.toContain(email)
    expect(lines.join("\n")).not.toContain("Chrome")
  })
})
