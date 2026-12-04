import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { createApp } from "../../../src/app"
import { ErrorResponse } from "../../../src/shared/errors"
import type { Mailer } from "../../../src/shared/mailer"
import { SessionResponse } from "../../../src/identity/routes/auth-routes"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { createRecordingMailer, postJson, signUpVerified } from "../services/support"

const MINUTE = 60 * 1000
const DAY = 24 * 60 * 60 * 1000
const email = "ada@example.com"
const oldPassword = "correct horse"
const newPassword = "battery staple"

const setup = () => {
  let current = new Date("2026-01-01T00:00:00Z")
  const recording = createRecordingMailer()
  // Delegates to the recording mailer until a test swaps in a stub (sign-up needs the recording one to read its code).
  let active: Mailer = recording.mailer
  const app = createApp({
    checkDatabase: async () => {},
    ...createInMemoryRepositories(),
    mailer: { send: (message) => active.send(message) },
    now: () => current,
    cookieSecure: true,
  })
  return {
    app,
    recording,
    useMailer: (mailer: Mailer) => {
      active = mailer
    },
    advance: (milliseconds: number) => {
      current = new Date(current.getTime() + milliseconds)
    },
  }
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}`, "content-type": "application/json" })

const changePassword = (context: ReturnType<typeof setup>, token: string, body: unknown) =>
  context.app.request("/v1/users/me/password", { method: "POST", headers: bearer(token), body: JSON.stringify(body) })

const logIn = (context: ReturnType<typeof setup>, password: string, address = email) =>
  postJson(context.app, "/v1/auth/log-in", { email: address, password })

const me = (context: ReturnType<typeof setup>, token: string) =>
  context.app.request("/v1/users/me", { headers: { authorization: `Bearer ${token}` } })

const codeOf = async (response: Response) => ErrorResponse.parse(await response.json()).code

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "log").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe("POST /v1/users/me/password", () => {
  test("returns 204, then the new password logs in and the old one answers 401", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await changePassword(context, token, { currentPassword: oldPassword, newPassword })

    expect(response.status).toBe(204)
    expect((await logIn(context, newPassword)).status).toBe(200)
    const old = await logIn(context, oldPassword)
    expect(old.status).toBe(401)
    expect(await codeOf(old)).toBe("unauthenticated")
  })

  test("keeps the calling session, revokes the other sessions of the User and leaves another User alone", async () => {
    const context = setup()
    const sessionA = await signUpVerified(context.app, context.recording)
    const sessionB = SessionResponse.parse(await (await logIn(context, oldPassword)).json())
    const stranger = await signUpVerified(context.app, context.recording, "grace@example.com")

    await changePassword(context, sessionA.token, { currentPassword: oldPassword, newPassword })

    expect((await me(context, sessionA.token)).status).toBe(200)
    const revoked = await me(context, sessionB.token)
    expect(revoked.status).toBe(401)
    expect(await codeOf(revoked)).toBe("unauthenticated")
    expect((await me(context, stranger.token)).status).toBe(200)
  })

  test.each([
    ["a new password of 7 characters", { currentPassword: oldPassword, newPassword: "1234567" }],
    ["a new password of 129 characters", { currentPassword: oldPassword, newPassword: "a".repeat(129) }],
    ["a missing current password", { newPassword }],
    ["an empty current password", { currentPassword: "", newPassword }],
  ])("returns 400 invalid_input for %s and changes nothing", async (_name, body) => {
    const context = setup()
    const sessionA = await signUpVerified(context.app, context.recording)
    const sessionB = SessionResponse.parse(await (await logIn(context, oldPassword)).json())

    const response = await changePassword(context, sessionA.token, body)

    expect(response.status).toBe(400)
    expect(await codeOf(response)).toBe("invalid_input")
    expect((await logIn(context, oldPassword)).status).toBe(200)
    expect((await me(context, sessionB.token)).status).toBe(200)
  })

  test("returns 403 incorrect_password for a wrong current password: nothing changes and no email is sent", async () => {
    const context = setup()
    const sessionA = await signUpVerified(context.app, context.recording)
    const sessionB = SessionResponse.parse(await (await logIn(context, oldPassword)).json())
    const sentBefore = context.recording.sent.length

    const response = await changePassword(context, sessionA.token, { currentPassword: "wrong", newPassword })

    expect(response.status).toBe(403)
    expect(await codeOf(response)).toBe("incorrect_password")
    expect((await logIn(context, oldPassword)).status).toBe(200)
    expect((await me(context, sessionB.token)).status).toBe(200)
    expect(context.recording.sent).toHaveLength(sentBefore)
  })

  test("throttles after 5 wrong passwords, lifts after 15 minutes and keys on the User", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const stranger = await signUpVerified(context.app, context.recording, "grace@example.com")
    const attempt = (password: string, as = token) =>
      changePassword(context, as, { currentPassword: password, newPassword })

    for (let index = 0; index < 5; index++) expect((await attempt("wrong")).status).toBe(403)

    const blocked = await attempt(oldPassword)
    expect(blocked.status).toBe(429)
    expect(await codeOf(blocked)).toBe("too_many_attempts")
    expect(logged.mock.calls.some(([line]) => String(line).includes('"auth_throttled"') && String(line).includes("password_check"))).toBe(true)
    expect((await attempt("wrong", stranger.token)).status).toBe(403)
    context.advance(15 * MINUTE)
    expect((await attempt(oldPassword)).status).toBe(204)
  })

  test("returns 401 unauthenticated with no session and 401 session_expired with an expired one", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const body = { currentPassword: oldPassword, newPassword }

    const none = await postJson(context.app, "/v1/users/me/password", body)
    context.advance(31 * DAY)
    const expired = await changePassword(context, token, body)

    expect(none.status).toBe(401)
    expect(await codeOf(none)).toBe("unauthenticated")
    expect(expired.status).toBe(401)
    expect(await codeOf(expired)).toBe("session_expired")
  })

  test("emails exactly one plain-text notice with the UTC time, and neither password", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const sentBefore = context.recording.sentTo(email).length

    await changePassword(context, token, { currentPassword: oldPassword, newPassword })

    const notices = context.recording.sentTo(email).slice(sentBefore)
    expect(notices).toHaveLength(1)
    const [notice] = notices
    expect(notice?.subject).toBe("Your Harness password was changed")
    expect(notice?.text).toContain("2026-01-01 00:00 UTC")
    expect(notice?.text).toContain("If this wasn't you")
    expect(notice?.text).not.toContain(oldPassword)
    expect(notice?.text).not.toContain(newPassword)
  })

  test.each([
    ["a mailer that reports a failure", { send: async () => ({ ok: false, reason: "unreachable" }) } satisfies Mailer],
    ["a mailer that never resolves", { send: () => new Promise<never>(() => {}) } satisfies Mailer],
  ])("still returns 204 and changes the password with %s", async (_name, stub) => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    context.useMailer(stub)

    const response = await changePassword(context, token, { currentPassword: oldPassword, newPassword })

    expect(response.status).toBe(204)
    expect((await logIn(context, newPassword)).status).toBe(200)
  })

  test("logs account_password_changed with the user id only, and no line carries the email or a password", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    await changePassword(context, token, { currentPassword: oldPassword, newPassword })

    const lines = logged.mock.calls.map(([line]) => String(line))
    const changed = lines.filter((line) => line.includes('"account_password_changed"'))
    expect(changed).toHaveLength(1)
    expect(Object.keys(JSON.parse(changed[0] ?? "{}")).includes("user_id")).toBe(true)
    for (const line of lines) {
      expect(line).not.toContain(email)
      expect(line).not.toContain(oldPassword)
      expect(line).not.toContain(newPassword)
    }
  })
})
