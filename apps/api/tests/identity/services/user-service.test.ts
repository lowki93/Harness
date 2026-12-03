import { createHash } from "node:crypto"

import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { credentials, DAY, setup, source } from "./support"

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "log").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe("UserService.signUp", () => {
  test("stores an argon2id hash and only the SHA-256 hash of the verification token", async () => {
    const { userService, userRepository, emailVerificationRepository } = setup()

    const result = await userService.signUp({ ...credentials, source })

    if (!result.ok) throw new Error("unexpected")
    const user = await userRepository.findByEmail("ada@example.com")
    expect(user?.passwordHash).toStartWith("$argon2id$")
    expect(user?.verified).toBe(false)
    const tokenHash = createHash("sha256").update(result.verificationToken).digest("hex")
    expect((await emailVerificationRepository.findByTokenHash(tokenHash))?.userId).toBe(user?.id)
    expect(await emailVerificationRepository.findByTokenHash(result.verificationToken)).toBeUndefined()
  })

  test("normalises the email by trimming and lower-casing it", async () => {
    const { userService } = setup()

    const result = await userService.signUp({ email: "  Ada@Example.COM ", password: "correct horse", source })

    expect(result).toMatchObject({ ok: true, email: "ada@example.com" })
  })

  test("returns email_taken for a verified email in any case, and sends nothing", async () => {
    const { userService, signUpAndVerify, sent } = setup()
    await signUpAndVerify()
    const before = sent.length

    const result = await userService.signUp({ email: "ADA@example.com", password: "another one1", source })

    expect(result).toEqual({ ok: false, code: "email_taken" })
    expect(sent).toHaveLength(before)
  })

  test("replaces the password of an unverified email, keeps the user id and issues a new token", async () => {
    const { userService, userRepository } = setup()
    const first = await userService.signUp({ ...credentials, source })
    const before = await userRepository.findByEmail("ada@example.com")

    const second = await userService.signUp({ email: "ada@example.com", password: "another one1", source })

    if (!first.ok || !second.ok) throw new Error("unexpected")
    const after = await userRepository.findByEmail("ada@example.com")
    expect(after?.id).toBe(before?.id)
    expect(await Bun.password.verify("another one1", after?.passwordHash ?? "")).toBe(true)
    expect(second.verificationToken).not.toBe(first.verificationToken)
  })

  test("issues distinct 43-character base64url verification tokens", async () => {
    const { userService } = setup()

    const first = await userService.signUp({ email: "a@example.com", password: "correct horse", source })
    const second = await userService.signUp({ email: "b@example.com", password: "correct horse", source })

    if (!first.ok || !second.ok) throw new Error("unexpected")
    expect(first.verificationToken).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(first.verificationToken).not.toBe(second.verificationToken)
  })

  test("returns too_many_attempts from the 11th sign-up of one source within an hour, and not for another source", async () => {
    const { userService } = setup()
    for (let index = 0; index < 10; index++) {
      const accepted = await userService.signUp({ email: `user${index}@example.com`, password: "correct horse", source })
      expect(accepted.ok).toBe(true)
    }

    const blocked = await userService.signUp({ email: "user10@example.com", password: "correct horse", source })
    const other = await userService.signUp({ email: "user10@example.com", password: "correct horse", source: "203.0.113.8" })

    expect(blocked).toEqual({ ok: false, code: "too_many_attempts" })
    expect(other.ok).toBe(true)
  })

  test("accepts sign-ups from a source again once the hour has passed", async () => {
    const { userService, advance } = setup()
    for (let index = 0; index < 10; index++) {
      const accepted = await userService.signUp({ email: `user${index}@example.com`, password: "correct horse", source })
      expect(accepted.ok).toBe(true)
    }

    advance(DAY / 24 + 1000)
    const result = await userService.signUp({ email: "user10@example.com", password: "correct horse", source })

    expect(result.ok).toBe(true)
  })
})

describe("UserService.currentUser", () => {
  test("returns the id and email of the authenticated session", async () => {
    const { signUpAndVerify, userService, sessionService } = setup()
    const signedUp = await signUpAndVerify()
    const authenticated = await sessionService.authenticate(signedUp.token)
    if (!authenticated.ok) throw new Error("unexpected")

    const user = userService.currentUser(authenticated.session)

    expect(user).toEqual({ id: authenticated.session.userId, email: "ada@example.com" })
  })
})
