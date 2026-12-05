import { createHash } from "node:crypto"

import { describe, expect, test } from "bun:test"

import { createAccountService } from "../../../src/identity/services/account-service"
import { createVerificationSendThrottle } from "../../../src/identity/services/throttle"
import { credentials, setup } from "./support"

const MINUTE = 60 * 1000

// Signs up, verifies and resolves the session behind the token, as the middleware does.
const signedIn = async (context: ReturnType<typeof setup>) => {
  const { token } = await context.signUpAndVerify()
  const result = await context.sessionService.authenticate(token)
  if (!result.ok) throw new Error("session not found")
  return result.session
}

describe("accountService.changePassword", () => {
  test("stores an argon2id hash of the new password, never the raw password", async () => {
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
    expect(await Bun.password.verify("a brand new secret", stored?.passwordHash ?? "")).toBe(true)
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
      emailChanges: context.emailChangeRepository,
      mailer: context.mailer,
      now: context.now,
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

    const code = /\b(\d{6})\b/.exec(context.sentTo(newEmail)[0]?.text ?? "")?.[1] ?? ""
    const stored = await context.emailChangeRepository.find(session.userId)
    expect(code).toMatch(/^\d{6}$/)
    expect(stored?.codeHash).toBe(createHash("sha256").update(code).digest("hex"))
    expect(stored?.codeHash).not.toContain(code)
    expect(stored?.newEmail).toBe(newEmail)
    const result = await context.accountService.confirmEmailChange({ session, code })
    expect(result).toEqual({ ok: true, email: newEmail })
  })

  test("answers incorrect_code for a wrong code of the right length without throwing", async () => {
    const context = setup()
    const session = await signedIn(context)
    await context.accountService.requestEmailChange({
      session,
      newEmail: "ada.new@example.com",
      currentPassword: credentials.password,
    })
    const code = /\b(\d{6})\b/.exec(context.sentTo("ada.new@example.com")[0]?.text ?? "")?.[1] ?? ""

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
    expect(notices[0]?.subject).toBe("Your Harness account was deleted")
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
      emailChanges: context.emailChangeRepository,
      mailer: context.mailer,
      now: context.now,
      sendThrottle: createVerificationSendThrottle(context.now),
    })

    const result = await racing.deleteUser({ session, currentPassword: credentials.password })

    expect(result).toEqual({ ok: true })
    expect(context.sent).toHaveLength(sentBefore)
  })
})
