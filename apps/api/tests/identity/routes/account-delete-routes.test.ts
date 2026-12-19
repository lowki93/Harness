import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { hashSecret } from "../../../src/identity/domain/verification"
import { createApp } from "../../../src/app"
import { ErrorResponse } from "../../../src/shared/errors"
import type { Mailer } from "../../../src/shared/mailer"
import { PasswordResetResponse, SessionResponse } from "../../../src/identity/routes/auth-routes"
import { createInMemoryAvatarStorage } from "../../shared/fakes/in-memory-avatar-storage"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { codeFrom, createRecordingMailer, postJson, signUpVerified } from "../services/support"

const MINUTE = 60 * 1000
const DAY = 24 * 60 * 60 * 1000
const email = "ada@example.com"
const password = "correct horse"

const setup = () => {
  let current = new Date("2026-01-01T00:00:00Z")
  const recording = createRecordingMailer()
  // Delegates to the recording mailer until a test swaps in a stub (sign-up needs the recording one to read its code).
  let active: Mailer = recording.mailer
  const repositories = createInMemoryRepositories()
  const avatars = createInMemoryAvatarStorage()
  const backgroundTasks: Promise<unknown>[] = []
  const app = createApp({
    checkDatabase: async () => {},
    ...repositories,
    mailer: { send: (message) => active.send(message) },
    now: () => current,
    appBaseUrl: "https://harness.example.com",
    cookieSecure: true,
    clientAddress: () => "unknown",
    avatarStorage: avatars.storage,
    background: (task) => void backgroundTasks.push(task),
  })
  return {
    app,
    avatars,
    settleBackground: async () => void (await Promise.all(backgroundTasks)),
    repositories,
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

const deleteUser = (context: ReturnType<typeof setup>, token: string, body: unknown) =>
  context.app.request("/v1/users/me/delete", { method: "POST", headers: bearer(token), body: JSON.stringify(body) })

const logIn = (context: ReturnType<typeof setup>, address = email) =>
  postJson(context.app, "/v1/auth/log-in", { email: address, password })

const me = (context: ReturnType<typeof setup>, token: string) =>
  context.app.request("/v1/users/me", { headers: { authorization: `Bearer ${token}` } })

const codeOf = async (response: Response) => ErrorResponse.parse(await response.json()).code

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe("POST /v1/users/me/delete", () => {
  test("returns 204 and clears the session cookie", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await deleteUser(context, token, { currentPassword: password })

    expect(response.status).toBe(204)
    const cookie = response.headers.get("set-cookie") ?? ""
    expect(cookie).toContain("harness_session=")
    expect(cookie).toContain("Max-Age=0")
  })

  test("afterwards the old credentials answer 401 and the same email signs up as new", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    await deleteUser(context, token, { currentPassword: password })

    const old = await logIn(context)
    expect(old.status).toBe(401)
    expect(await codeOf(old)).toBe("unauthenticated")
    const again = await postJson(context.app, "/v1/auth/sign-up", { email, password })
    expect(again.status).toBe(201)
  })

  test("revokes the other sessions of the User and leaves another User alone", async () => {
    const context = setup()
    const sessionA = await signUpVerified(context.app, context.recording)
    const sessionB = SessionResponse.parse(await (await logIn(context)).json())
    const stranger = await signUpVerified(context.app, context.recording, "grace@example.com")

    await deleteUser(context, sessionA.token, { currentPassword: password })

    const revoked = await me(context, sessionB.token)
    expect(revoked.status).toBe(401)
    expect(await codeOf(revoked)).toBe("unauthenticated")
    expect((await me(context, sessionA.token)).status).toBe(401)
    expect((await me(context, stranger.token)).status).toBe(200)
  })

  test("deletes the User's passkeys and pending registration and leaves another User's alone", async () => {
    const context = setup()
    const sessionA = await signUpVerified(context.app, context.recording)
    await signUpVerified(context.app, context.recording, "grace@example.com")
    const userId = (await context.repositories.userRepository.findByEmail(email))?.id ?? ""
    const strangerId = (await context.repositories.userRepository.findByEmail("grace@example.com"))?.id ?? ""
    const { passkeyRepository, passkeyRegistrationRepository } = context.repositories
    const expiresAt = new Date("2026-01-01T00:05:00Z")
    for (const owner of [userId, strangerId]) {
      await passkeyRepository.create({
        userId: owner,
        credentialId: `credential-of-${owner}`,
        publicKey: "key",
        counter: 0,
        transports: [],
        name: "Laptop",
        now: new Date("2026-01-01T00:00:00Z"),
      })
      await passkeyRegistrationRepository.save({ userId: owner, challenge: "pending", expiresAt })
    }

    await deleteUser(context, sessionA.token, { currentPassword: password })

    expect(await passkeyRepository.listByUserId(userId)).toEqual([])
    expect(await passkeyRegistrationRepository.consume(userId, new Date("2026-01-01T00:01:00Z"))).toBeUndefined()
    expect(await passkeyRepository.listByUserId(strangerId)).toHaveLength(1)
    expect(await passkeyRegistrationRepository.consume(strangerId, new Date("2026-01-01T00:01:00Z"))).toBe("pending")
  })

  test("deletes the User's notifications and leaves another User's alone", async () => {
    const context = setup()
    const sessionA = await signUpVerified(context.app, context.recording)
    await logIn(context)
    await signUpVerified(context.app, context.recording, "grace@example.com")
    await postJson(context.app, "/v1/auth/log-in", { email: "grace@example.com", password })
    const userId = (await context.repositories.userRepository.findByEmail(email))?.id ?? ""
    const strangerId = (await context.repositories.userRepository.findByEmail("grace@example.com"))?.id ?? ""
    const { notificationRepository } = context.repositories
    expect(await notificationRepository.countUnread(userId)).toBe(1)

    await deleteUser(context, sessionA.token, { currentPassword: password })

    expect(await notificationRepository.countUnread(userId)).toBe(0)
    expect(await notificationRepository.listNewest(userId, 10)).toHaveLength(0)
    expect(await notificationRepository.countUnread(strangerId)).toBe(1)
  })

  test("purges the User's photos in the background and leaves another User's alone", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const user = await context.repositories.userRepository.findByEmail(email)
    context.avatars.put(`avatars/${user?.id}/current.jpg`)
    context.avatars.put(`avatars/${user?.id}/abandoned.webp`)
    context.avatars.put("avatars/someone-else/theirs.jpg")

    const response = await deleteUser(context, token, { currentPassword: password })
    await context.settleBackground()

    expect(response.status).toBe(204)
    expect([...context.avatars.objects.keys()]).toEqual(["avatars/someone-else/theirs.jpg"])
  })

  test("a storage failure still answers 204 and logs avatar_cleanup_failed", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const user = await context.repositories.userRepository.findByEmail(email)
    context.avatars.put(`avatars/${user?.id}/current.jpg`)
    context.avatars.failWith()
    const errors = spyOn(console, "error").mockImplementation(() => {})

    try {
      const response = await deleteUser(context, token, { currentPassword: password })
      await context.settleBackground()

      expect(response.status).toBe(204)
      const line = JSON.parse(String(errors.mock.calls[0]?.[0])) as Record<string, unknown>
      expect(line["message"]).toBe("avatar_cleanup_failed")
      expect(line["user_id"]).toBe(user?.id)
    } finally {
      errors.mockRestore()
    }
  })

  const requestPasswordReset = async (context: ReturnType<typeof setup>) => {
    const response = await postJson(context.app, "/v1/auth/password-reset", { email })
    const { resetToken } = PasswordResetResponse.parse(await response.json())
    return { resetToken, code: codeFrom(context.recording.sentTo(email).at(-1)) }
  }
  const confirmReset = (context: ReturnType<typeof setup>, reset: { resetToken: string; code: string }) =>
    postJson(context.app, "/v1/auth/password-reset/confirm", { ...reset, newPassword: "battery staple" })

  test("control: a pending password reset code works while the User exists", async () => {
    const context = setup()
    await signUpVerified(context.app, context.recording)
    const reset = await requestPasswordReset(context)

    expect((await confirmReset(context, reset)).status).toBe(200)
  })

  test("a pending password reset code no longer works and only the deletion notice goes out", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const reset = await requestPasswordReset(context)
    const sentBefore = context.recording.sent.length

    await deleteUser(context, token, { currentPassword: password })

    const response = await confirmReset(context, reset)
    expect(response.status).toBe(400)
    expect(await codeOf(response)).toBe("incorrect_code")
    expect(context.recording.sent.length).toBe(sentBefore + 1)
    // The row itself is gone, not only unusable through a missing User.
    const row = await context.repositories.passwordResetRepository.consumeAttempt(hashSecret(reset.resetToken), new Date())
    expect(row.status).toBe("unknown")
  })

  test("a pending email change is removed with the User", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const user = await context.repositories.userRepository.findByEmail(email)
    const userId = user?.id ?? ""
    await context.app.request("/v1/users/me/email", {
      method: "POST",
      headers: bearer(token),
      body: JSON.stringify({ newEmail: "new@example.com", currentPassword: password }),
    })
    expect(await context.repositories.emailChangeRepository.find(userId)).toBeDefined()

    await deleteUser(context, token, { currentPassword: password })

    expect(await context.repositories.emailChangeRepository.find(userId)).toBeUndefined()
  })

  test.each([
    ["a missing current password", {}],
    ["an empty current password", { currentPassword: "" }],
    ["a current password of 129 characters", { currentPassword: "a".repeat(129) }],
  ])("returns 400 invalid_input for %s and deletes nothing", async (_name, body) => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    const response = await deleteUser(context, token, body)

    expect(response.status).toBe(400)
    expect(await codeOf(response)).toBe("invalid_input")
    expect((await logIn(context)).status).toBe(200)
  })

  test("returns 403 incorrect_password for a wrong password: nothing is deleted and no email is sent", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const sentBefore = context.recording.sent.length

    const response = await deleteUser(context, token, { currentPassword: "wrong" })

    expect(response.status).toBe(403)
    expect(await codeOf(response)).toBe("incorrect_password")
    expect((await logIn(context)).status).toBe(200)
    expect((await me(context, token)).status).toBe(200)
    expect(context.recording.sent).toHaveLength(sentBefore)
  })

  test("throttles after 5 wrong passwords, deletes nothing, and lifts after 15 minutes", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    for (let index = 0; index < 5; index++) {
      expect((await deleteUser(context, token, { currentPassword: "wrong" })).status).toBe(403)
    }

    const blocked = await deleteUser(context, token, { currentPassword: password })
    expect(blocked.status).toBe(429)
    expect(await codeOf(blocked)).toBe("too_many_attempts")
    expect((await me(context, token)).status).toBe(200)
    context.advance(15 * MINUTE)
    expect((await deleteUser(context, token, { currentPassword: password })).status).toBe(204)
  })

  test("shares the wrong-password counter with Change password", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    for (let index = 0; index < 5; index++) {
      await context.app.request("/v1/users/me/password", {
        method: "POST",
        headers: bearer(token),
        body: JSON.stringify({ currentPassword: "wrong", newPassword: "battery staple" }),
      })
    }

    expect((await deleteUser(context, token, { currentPassword: password })).status).toBe(429)
  })

  test("returns 401 unauthenticated with no session and 401 session_expired with an expired one", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const body = { currentPassword: password }

    const none = await postJson(context.app, "/v1/users/me/delete", body)
    context.advance(31 * DAY)
    const expired = await deleteUser(context, token, body)

    expect(none.status).toBe(401)
    expect(await codeOf(none)).toBe("unauthenticated")
    expect(expired.status).toBe(401)
    expect(await codeOf(expired)).toBe("session_expired")
  })

  test("emails exactly one plain-text notice with the UTC time to the deleted address, without the password", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    const sentBefore = context.recording.sentTo(email).length

    await deleteUser(context, token, { currentPassword: password })

    const notices = context.recording.sentTo(email).slice(sentBefore)
    expect(notices).toHaveLength(1)
    const [notice] = notices
    expect(notice?.template).toBe("account-deleted")
    expect(notice?.variables).toEqual({ deletedAt: "2026-01-01 00:00 UTC" })
  })

  test.each([
    ["a mailer that reports a failure", { send: async () => ({ ok: false, reason: "unreachable" }) } satisfies Mailer],
    ["a mailer that never resolves", { send: () => new Promise<never>(() => {}) } satisfies Mailer],
  ])("still returns 204 and deletes the User with %s", async (_name, stub) => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)
    context.useMailer(stub)

    const response = await deleteUser(context, token, { currentPassword: password })

    expect(response.status).toBe(204)
    expect((await logIn(context)).status).toBe(401)
  })

  test("logs user_deleted with the user id only, and no line carries the email, password or token", async () => {
    const context = setup()
    const { token } = await signUpVerified(context.app, context.recording)

    await deleteUser(context, token, { currentPassword: password })

    const lines = logged.mock.calls.map(([line]) => String(line))
    const deleted = lines.filter((line) => line.includes('"user_deleted"'))
    expect(deleted).toHaveLength(1)
    expect(Object.keys(JSON.parse(deleted[0] ?? "{}")).includes("user_id")).toBe(true)
    for (const line of lines) {
      expect(line).not.toContain(email)
      expect(line).not.toContain(password)
      expect(line).not.toContain(token)
    }
  })
})
