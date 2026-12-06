import { createHash } from "node:crypto"

import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { verifyPassword } from "../../../src/shared/password"
import { codeFrom, credentials, DAY, setup, source } from "./support"

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe("UserService.signUp", () => {
  test("stores a PBKDF2 hash and only the SHA-256 hash of the verification token", async () => {
    const { userService, userRepository, emailVerificationRepository } = setup()

    const result = await userService.signUp({ ...credentials, source })

    if (!result.ok) throw new Error("unexpected")
    const user = await userRepository.findByEmail("ada@example.com")
    expect(user?.passwordHash).toStartWith("$pbkdf2-sha256$")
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
    expect(await verifyPassword("another one1", after?.passwordHash ?? "")).toBe(true)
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

describe("UserService.signUp re-sign-up of an unverified email", () => {
  test("voids the old token and code: only the newest sign-up can verify", async () => {
    const harness = setup()
    const first = await harness.userService.signUp({ ...credentials, source })
    const firstCode = codeFrom(harness.sentTo(credentials.email).at(-1))
    const second = await harness.userService.signUp({ email: credentials.email, password: "another one1", source })
    if (!first.ok || !second.ok) throw new Error("unexpected")
    const secondCode = codeFrom(harness.sentTo(credentials.email).at(-1))

    const oldAttempt = await harness.sessionService.verify({ verificationToken: first.verificationToken, code: firstCode })
    const newAttempt = await harness.sessionService.verify({ verificationToken: second.verificationToken, code: secondCode })

    expect(oldAttempt).toEqual({ ok: false, code: "unauthenticated" })
    expect(newAttempt.ok).toBe(true)
  })

  test("a verify of the old token that lands in the middle of the re-sign-up answers unauthenticated and leaves the user unverified", async () => {
    const harness = setup()
    const first = await harness.userService.signUp({ ...credentials, source })
    if (!first.ok) throw new Error("unexpected")
    const firstCode = codeFrom(harness.sentTo(credentials.email).at(-1))
    const replace = harness.userRepository.replaceUnverifiedPassword
    let interleaved: Awaited<ReturnType<typeof harness.sessionService.verify>> | undefined
    Object.assign(harness.userRepository, {
      replaceUnverifiedPassword: async (input: Parameters<typeof replace>[0]) => {
        interleaved = await harness.sessionService.verify({ verificationToken: first.verificationToken, code: firstCode })
        return replace(input)
      },
    })

    const second = await harness.userService.signUp({ email: credentials.email, password: "another one1", source })

    expect(second.ok).toBe(true)
    expect(interleaved).toEqual({ ok: false, code: "unauthenticated" })
    const stored = await harness.userRepository.findByEmail(credentials.email)
    expect(stored?.verified).toBe(false)
    expect(await verifyPassword("another one1", stored?.passwordHash ?? "")).toBe(true)
  })

  test("answers email_taken and sends no code when the owner verified in the middle of the request", async () => {
    const harness = setup()
    const first = await harness.userService.signUp({ ...credentials, source })
    if (!first.ok) throw new Error("unexpected")
    const firstCode = codeFrom(harness.sentTo(credentials.email).at(-1))
    const find = harness.userRepository.findByEmail
    Object.assign(harness.userRepository, {
      findByEmail: async (email: string) => {
        const stale = await find(email)
        await harness.sessionService.verify({ verificationToken: first.verificationToken, code: firstCode })
        return stale
      },
    })
    const sentBefore = harness.sent.length

    const second = await harness.userService.signUp({ email: credentials.email, password: "another one1", source })

    expect(second).toEqual({ ok: false, code: "email_taken" })
    expect(harness.sent).toHaveLength(sentBefore)
    const stored = await harness.userRepository.findByEmail(credentials.email)
    expect(await verifyPassword(credentials.password, stored?.passwordHash ?? "")).toBe(true)
  })
})

describe("UserService.signUp racing another re-sign-up", () => {
  test("the sign-up whose password was replaced answers unauthenticated and the other token verifies", async () => {
    const harness = setup()
    await harness.userService.signUp({ ...credentials, source })
    const replace = harness.userRepository.replaceUnverifiedPassword
    let inner: Awaited<ReturnType<typeof harness.userService.signUp>> | undefined
    Object.assign(harness.userRepository, {
      replaceUnverifiedPassword: async (input: Parameters<typeof replace>[0]) => {
        Object.assign(harness.userRepository, { replaceUnverifiedPassword: replace })
        const replaced = await replace(input)
        inner = await harness.userService.signUp({ email: credentials.email, password: "third one123", source })
        return replaced
      },
    })
    const sentBefore = harness.sent.length

    const outer = await harness.userService.signUp({ email: credentials.email, password: "another one1", source })

    if (!outer.ok || inner === undefined || !inner.ok) throw new Error("unexpected")
    const innerCode = codeFrom(harness.sent[sentBefore])
    const outerAttempt = await harness.sessionService.verify({ verificationToken: outer.verificationToken, code: innerCode })
    const innerAttempt = await harness.sessionService.verify({ verificationToken: inner.verificationToken, code: innerCode })
    expect(outerAttempt).toEqual({ ok: false, code: "unauthenticated" })
    expect(innerAttempt.ok).toBe(true)
  })
})

describe("UserService.currentUser", () => {
  test("returns the stored profile of the authenticated session, empty for a new user", async () => {
    const { signUpAndVerify, userService, sessionService } = setup()
    const signedUp = await signUpAndVerify()
    const authenticated = await sessionService.authenticate(signedUp.token)
    if (!authenticated.ok) throw new Error("unexpected")

    const user = await userService.currentUser(authenticated.session)

    expect(user).toEqual({
      id: authenticated.session.userId,
      email: "ada@example.com",
      username: null,
      fullName: null,
      avatarKey: null,
    })
  })
})
