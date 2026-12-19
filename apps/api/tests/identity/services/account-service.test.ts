import { createHash } from "node:crypto"

import { describe, expect, spyOn, test, type Mock } from "bun:test"

import { createAccountService } from "../../../src/identity/services/account-service"
import { createVerificationSendThrottle } from "../../../src/identity/services/throttle"
import { verifyPassword } from "../../../src/shared/password"
import type { UserDeletionHook } from "../../../src/shared/user-deletion-hook"
import { createRecordingUserDeletionHook } from "../../shared/fakes/recording-user-deletion-hook"
import { appBaseUrl, codeFrom, credentials, setup } from "./support"

const MINUTE = 60 * 1000

// Signs up, verifies and resolves the session behind the token, as the middleware does.
const signedIn = async (context: ReturnType<typeof setup>) => {
  const { token } = await context.signUpAndVerify()
  const result = await context.sessionService.authenticate(token)
  if (!result.ok) throw new Error("session not found")
  return result.session
}

describe("accountService.changePassword", () => {
  test("stores a PBKDF2 hash of the new password, never the raw password", async () => {
    const context = setup()
    const session = await signedIn(context)

    const result = await context.accountService.changePassword({
      session,
      currentPassword: credentials.password,
      newPassword: "a brand new secret",
    })

    expect(result).toEqual({ ok: true })
    const stored = await context.userRepository.findById(session.userId)
    expect(stored?.passwordHash).not.toBe("a brand new secret")
    expect(await verifyPassword("a brand new secret", stored?.passwordHash ?? "")).toBe(true)
  })

  test("answers incorrect_password and changes nothing for a wrong current password", async () => {
    const context = setup()
    const session = await signedIn(context)
    const before = await context.userRepository.findById(session.userId)

    const result = await context.accountService.changePassword({
      session,
      currentPassword: "wrong password",
      newPassword: "a brand new secret",
    })

    expect(result).toEqual({ ok: false, code: "incorrect_password" })
    expect((await context.userRepository.findById(session.userId))?.passwordHash).toBe(before?.passwordHash)
    expect(context.sentTo(credentials.email)).toHaveLength(1)
  })

  test("when the hash changed concurrently: incorrect_password, no revocation, no notice, no throttle failure", async () => {
    const context = setup()
    const session = await signedIn(context)
    const secondDevice = await context.sessionService.logIn(credentials)
    if (!secondDevice.ok || secondDevice.status !== "signed_in") throw new Error("log in failed")
    const racing = createAccountService({
      users: { ...context.userRepository, updatePassword: async () => false },
      sessions: context.sessionRepository,
      passwordCheck: context.passwordCheck,
      emailChanges: context.emailChangeRepository,
      mailer: context.mailer,
      now: context.now,
      appBaseUrl,
      sendThrottle: createVerificationSendThrottle(context.now),
    })
    const sentBefore = context.sent.length

    // 6 racing attempts: counted as failures they would trip the limit of 5.
    for (let index = 0; index < 6; index++) {
      const result = await racing.changePassword({
        session,
        currentPassword: credentials.password,
        newPassword: "a brand new secret",
      })
      expect(result).toEqual({ ok: false, code: "incorrect_password" })
    }

    expect((await context.sessionService.authenticate(secondDevice.token)).ok).toBe(true)
    expect(context.sent).toHaveLength(sentBefore)
  })

  test("answers too_many_attempts after 5 wrong passwords, even for the right one, until 15 minutes pass", async () => {
    const context = setup()
    const session = await signedIn(context)
    const attempt = (currentPassword: string) =>
      context.accountService.changePassword({ session, currentPassword, newPassword: "a brand new secret" })

    for (let index = 0; index < 5; index++) await attempt("wrong password")

    expect(await attempt(credentials.password)).toEqual({ ok: false, code: "too_many_attempts" })
    context.advance(15 * MINUTE)
    expect(await attempt(credentials.password)).toEqual({ ok: true })
  })
})

describe("accountService.requestEmailChange", () => {
  test("stores the sha256 of the code, never the code, and confirms it by constant-time comparison", async () => {
    const context = setup()
    const session = await signedIn(context)
    const newEmail = "ada.new@example.com"

    await context.accountService.requestEmailChange({ session, newEmail, currentPassword: credentials.password })

    const code = codeFrom(context.sentTo(newEmail)[0])
    const stored = await context.emailChangeRepository.find(session.userId)
    expect(code).toMatch(/^\d{6}$/)
    expect(stored?.codeHash).toBe(createHash("sha256").update(code).digest("hex"))
    expect(stored?.codeHash).not.toContain(code)
    expect(stored?.newEmail).toBe(newEmail)
    const result = await context.accountService.confirmEmailChange({ session, code })
    expect(result).toMatchObject({ ok: true, profile: { email: newEmail } })
  })

  test("publishes the new email to the user's streams once the change is confirmed", async () => {
    const context = setup()
    const session = await signedIn(context)
    await context.accountService.requestEmailChange({
      session,
      newEmail: "ada.new@example.com",
      currentPassword: credentials.password,
    })
    const code = codeFrom(context.sentTo("ada.new@example.com")[0])

    await context.accountService.confirmEmailChange({ session, code })

    expect(context.profileEvents.published).toEqual([
      { userId: session.userId, profile: { email: "ada.new@example.com", username: null, fullName: null, avatarUrl: null } },
    ])
  })

  test("publishes nothing for a wrong code", async () => {
    const context = setup()
    const session = await signedIn(context)
    await context.accountService.requestEmailChange({
      session,
      newEmail: "ada.new@example.com",
      currentPassword: credentials.password,
    })
    const code = codeFrom(context.sentTo("ada.new@example.com")[0])

    await context.accountService.confirmEmailChange({ session, code: code === "000000" ? "111111" : "000000" })

    expect(context.profileEvents.published).toEqual([])
  })

  test("answers incorrect_code for a wrong code of the right length without throwing", async () => {
    const context = setup()
    const session = await signedIn(context)
    await context.accountService.requestEmailChange({
      session,
      newEmail: "ada.new@example.com",
      currentPassword: credentials.password,
    })
    const code = codeFrom(context.sentTo("ada.new@example.com")[0])

    const result = await context.accountService.confirmEmailChange({ session, code: code === "000000" ? "111111" : "000000" })

    expect(result).toEqual({ ok: false, code: "incorrect_code" })
  })
})

describe("accountService.deleteUser", () => {
  test("erases the User, notices the address once and answers ok", async () => {
    const context = setup()
    const session = await signedIn(context)
    const sentBefore = context.sentTo(credentials.email).length

    const result = await context.accountService.deleteUser({ session, currentPassword: credentials.password })

    expect(result).toEqual({ ok: true })
    expect(await context.userRepository.findById(session.userId)).toBeUndefined()
    const notices = context.sentTo(credentials.email).slice(sentBefore)
    expect(notices).toHaveLength(1)
    expect(notices[0]?.template).toBe("account-deleted")
  })

  test("answers incorrect_password and deletes nothing for a wrong password", async () => {
    const context = setup()
    const session = await signedIn(context)
    const sentBefore = context.sent.length

    const result = await context.accountService.deleteUser({ session, currentPassword: "wrong password" })

    expect(result).toEqual({ ok: false, code: "incorrect_password" })
    expect(await context.userRepository.findById(session.userId)).toBeDefined()
    expect(context.sent).toHaveLength(sentBefore)
  })

  test("when another request deleted the User first: still ok, but no notice", async () => {
    const context = setup()
    const session = await signedIn(context)
    const sentBefore = context.sent.length
    const racing = createAccountService({
      users: { ...context.userRepository, deleteById: async () => false },
      sessions: context.sessionRepository,
      passwordCheck: context.passwordCheck,
      emailChanges: context.emailChangeRepository,
      mailer: context.mailer,
      now: context.now,
      appBaseUrl,
      sendThrottle: createVerificationSendThrottle(context.now),
    })

    const result = await racing.deleteUser({ session, currentPassword: credentials.password })

    expect(result).toEqual({ ok: true })
    expect(context.sent).toHaveLength(sentBefore)
  })
})

describe("accountService.deleteUser: user deletion hook", () => {
  const withHook = (
    context: ReturnType<typeof setup>,
    events: string[],
    deleteById = context.userRepository.deleteById,
    userDeletionHook: UserDeletionHook = createRecordingUserDeletionHook(events).hook,
  ) => {
    const tasks: Promise<unknown>[] = []
    const service = createAccountService({
      users: {
        ...context.userRepository,
        deleteById: async (id) => {
          events.push("deleteById")
          return deleteById(id)
        },
      },
      sessions: context.sessionRepository,
      passwordCheck: context.passwordCheck,
      emailChanges: context.emailChangeRepository,
      mailer: context.mailer,
      now: context.now,
      appBaseUrl,
      sendThrottle: createVerificationSendThrottle(context.now),
      userDeletionHook,
      background: (task) => void tasks.push(task),
    })
    return { service, settle: () => Promise.all(tasks) }
  }

  test("prepares before the delete and runs the cleanup in the background after it (AC19)", async () => {
    const context = setup()
    const session = await signedIn(context)
    const events: string[] = []
    const { service, settle } = withHook(context, events)

    const result = await service.deleteUser({ session, currentPassword: credentials.password })

    expect(result).toEqual({ ok: true })
    await settle()
    expect(events).toEqual([`prepare:${session.userId}`, "deleteById", `cleanup:${session.userId}`])
  })

  test("calls nothing on a wrong password", async () => {
    const context = setup()
    const session = await signedIn(context)
    const events: string[] = []
    const { service, settle } = withHook(context, events)

    const result = await service.deleteUser({ session, currentPassword: "wrong password" })
    await settle()

    expect(result).toEqual({ ok: false, code: "incorrect_password" })
    expect(events).toEqual([])
  })

  test("runs no cleanup when the delete removed nothing", async () => {
    const context = setup()
    const session = await signedIn(context)
    const events: string[] = []
    const { service, settle } = withHook(context, events, async () => false)

    await service.deleteUser({ session, currentPassword: credentials.password })
    await settle()

    expect(events).toEqual([`prepare:${session.userId}`, "deleteById"])
  })

  const loggedLines = (errors: Mock<typeof console.error>) => errors.mock.calls.map((call) => JSON.parse(String(call[0])) as Record<string, unknown>)

  test("a prepare that rejects still deletes the User and logs user_deletion_prepare_failed with the user id only (AC19)", async () => {
    const context = setup()
    const session = await signedIn(context)
    const events: string[] = []
    const failing: UserDeletionHook = { prepare: async () => Promise.reject(new Error("db down")) }
    const { service, settle } = withHook(context, events, undefined, failing)
    const errors = spyOn(console, "error").mockImplementation(() => {})

    try {
      const result = await service.deleteUser({ session, currentPassword: credentials.password })
      await settle()

      expect(result).toEqual({ ok: true })
      expect(events).toEqual(["deleteById"])
      expect(await context.userRepository.findById(session.userId)).toBeUndefined()
      const line = loggedLines(errors).find((entry) => entry["message"] === "user_deletion_prepare_failed")
      expect(line?.["user_id"]).toBe(session.userId)
      expect(Object.keys(line ?? {})).not.toContain("email")
    } finally {
      errors.mockRestore()
    }
  })

  test("a cleanup that rejects is logged as user_deletion_cleanup_failed and the deletion still answers ok", async () => {
    const context = setup()
    const session = await signedIn(context)
    const events: string[] = []
    const failing: UserDeletionHook = { prepare: async () => async () => Promise.reject(new Error("strava down")) }
    const { service, settle } = withHook(context, events, undefined, failing)
    const errors = spyOn(console, "error").mockImplementation(() => {})

    try {
      const result = await service.deleteUser({ session, currentPassword: credentials.password })
      await settle()

      expect(result).toEqual({ ok: true })
      expect(await context.userRepository.findById(session.userId)).toBeUndefined()
      const line = loggedLines(errors).find((entry) => entry["message"] === "user_deletion_cleanup_failed")
      expect(line?.["user_id"]).toBe(session.userId)
    } finally {
      errors.mockRestore()
    }
  })
})

describe("accountService.deleteUser: avatar purge", () => {
  const photo = (userId: string, name: string) => `avatars/${userId}/${name}`

  test("purges every object under the User's prefix in the background, and none of another User's", async () => {
    const context = setup()
    const session = await signedIn(context)
    context.avatars.put(photo(session.userId, "current.jpg"))
    context.avatars.put(photo(session.userId, "abandoned.png"))
    context.avatars.put(photo("someone-else", "theirs.jpg"))

    const result = await context.accountService.deleteUser({ session, currentPassword: credentials.password })
    await context.settleBackground()

    expect(result).toEqual({ ok: true })
    expect([...context.avatars.objects.keys()]).toEqual([photo("someone-else", "theirs.jpg")])
  })

  test("purges the photo through the background runner", async () => {
    const context = setup()
    const session = await signedIn(context)
    context.avatars.put(photo(session.userId, "current.jpg"))

    await context.accountService.deleteUser({ session, currentPassword: credentials.password })
    await context.settleBackground()
    expect(context.avatars.objects.has(photo(session.userId, "current.jpg"))).toBe(false)
  })

  test("a storage failure still answers ok and logs avatar_cleanup_failed with the user id only", async () => {
    const context = setup()
    const session = await signedIn(context)
    context.avatars.put(photo(session.userId, "current.jpg"))
    context.avatars.failWith()
    const errors = spyOn(console, "error").mockImplementation(() => {})

    try {
      const result = await context.accountService.deleteUser({ session, currentPassword: credentials.password })
      await context.settleBackground()

      expect(result).toEqual({ ok: true })
      expect(await context.userRepository.findById(session.userId)).toBeUndefined()
      const line = JSON.parse(String(errors.mock.calls[0]?.[0])) as Record<string, unknown>
      expect(line["message"]).toBe("avatar_cleanup_failed")
      expect(line["user_id"]).toBe(session.userId)
      expect(JSON.stringify(line)).not.toContain("current.jpg")
    } finally {
      errors.mockRestore()
    }
  })

  test("does not purge when the User was already deleted by another request", async () => {
    const context = setup()
    const session = await signedIn(context)
    context.avatars.put(photo(session.userId, "current.jpg"))
    const racing = createAccountService({
      users: { ...context.userRepository, deleteById: async () => false },
      sessions: context.sessionRepository,
      passwordCheck: context.passwordCheck,
      emailChanges: context.emailChangeRepository,
      mailer: context.mailer,
      now: context.now,
      appBaseUrl,
      sendThrottle: createVerificationSendThrottle(context.now),
      avatarStorage: context.avatars.storage,
      background: () => {},
    })

    await racing.deleteUser({ session, currentPassword: credentials.password })

    expect(context.avatars.deleted).toEqual([])
  })

  test("without storage configured, deleting still works and starts nothing", async () => {
    const context = setup()
    const session = await signedIn(context)
    const bare = createAccountService({
      users: context.userRepository,
      sessions: context.sessionRepository,
      passwordCheck: context.passwordCheck,
      emailChanges: context.emailChangeRepository,
      mailer: context.mailer,
      now: context.now,
      appBaseUrl,
      sendThrottle: createVerificationSendThrottle(context.now),
    })

    expect(await bare.deleteUser({ session, currentPassword: credentials.password })).toEqual({ ok: true })
  })
})


describe("accountService live stream closing", () => {
  test("changePassword closes the other streams and keeps the caller's", async () => {
    const context = setup()
    const session = await signedIn(context)

    await context.accountService.changePassword({ session, currentPassword: credentials.password, newPassword: "a brand new secret" })

    expect(context.profileEvents.closed).toEqual([
      { userId: session.userId, scope: { kind: "others", keepSessionId: session.sessionId } },
    ])
  })

  test("a wrong current password closes nothing", async () => {
    const context = setup()
    const session = await signedIn(context)

    await context.accountService.changePassword({ session, currentPassword: "wrong password", newPassword: "a brand new secret" })

    expect(context.profileEvents.closed).toEqual([])
  })

  test("deleteUser closes every stream of the user", async () => {
    const context = setup()
    const session = await signedIn(context)

    await context.accountService.deleteUser({ session, currentPassword: credentials.password })

    expect(context.profileEvents.closed).toEqual([{ userId: session.userId, scope: { kind: "all" } }])
  })
})
