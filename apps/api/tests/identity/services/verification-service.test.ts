import { createHash } from "node:crypto"

import { afterEach, beforeEach, describe, expect, spyOn, test, type Mock } from "bun:test"

import { codeMatches } from "../../../src/identity/domain/verification"
import { codeFrom, credentials, setup, source } from "./support"

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex")
const user = { id: "00000000-0000-4000-8000-000000000001", email: "ada@example.com" }

let logged: Mock<typeof console.log>
beforeEach(() => {
  logged = spyOn(console, "info").mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

// The service writes a row per user; a real user row keeps the in-memory state like the database.
const newUser = async (repositories: ReturnType<typeof setup>) => {
  const created = await repositories.userRepository.create({ email: user.email, passwordHash: "hash", now: new Date() })
  if (created === "email_taken") throw new Error("unexpected")
  return created
}

describe("VerificationService.issue", () => {
  test("stores the SHA-256 of the token and of the code, never the raw values", async () => {
    const harness = setup()
    const created = await newUser(harness)

    const token = await harness.verification.issue({ ...created, passwordHash: "hash" })

    const code = codeFrom(harness.sentTo(user.email)[0])
    expect(code).toMatch(/^\d{6}$/)
    const row = await harness.emailVerificationRepository.findByTokenHash(sha256(token))
    expect(row).toMatchObject({ userId: created.id, tokenHash: sha256(token), codeHash: sha256(code) })
    expect(row?.tokenHash).not.toBe(token)
    expect(row?.codeHash).not.toBe(code)
    expect(await harness.emailVerificationRepository.findByTokenHash(token)).toBeUndefined()
  })

  test("sets the expiry 15 minutes after the send", async () => {
    const harness = setup()
    const created = await newUser(harness)

    const token = await harness.verification.issue({ ...created, passwordHash: "hash" })

    const row = await harness.emailVerificationRepository.findByTokenHash(sha256(token))
    expect(row?.expiresAt).toEqual(new Date("2026-01-01T00:15:00Z"))
  })
})

describe("VerificationService.resend", () => {
  test("keeps the token, replaces the code hash and resets the attempts", async () => {
    const harness = setup()
    const created = await newUser(harness)
    const token = await harness.verification.issue({ ...created, passwordHash: "hash" })
    await harness.verification.verify({ verificationToken: token, code: "not-a-code" })
    const before = await harness.emailVerificationRepository.findByTokenHash(sha256(token))
    expect(before?.attempts).toBe(1)

    const result = await harness.verification.resend(token)

    expect(result).toEqual({ ok: true })
    const after = await harness.emailVerificationRepository.findByTokenHash(sha256(token))
    expect(after?.attempts).toBe(0)
    expect(after?.codeHash).toBe(sha256(codeFrom(harness.sentTo(user.email).at(-1))))
  })
})

describe("VerificationService.resend against a re-sign-up", () => {
  test("answers unauthenticated and sends nothing when a re-sign-up replaced the token between the lookup and the write", async () => {
    const harness = setup()
    const first = await harness.userService.signUp({ ...credentials, source })
    if (!first.ok) throw new Error("unexpected")
    const find = harness.userRepository.findById
    let second: Awaited<ReturnType<typeof harness.userService.signUp>> | undefined
    Object.assign(harness.userRepository, {
      findById: async (id: string) => {
        const found = await find(id)
        Object.assign(harness.userRepository, { findById: find })
        second = await harness.userService.signUp({ email: credentials.email, password: "another one1", source })
        return found
      },
    })
    const sentBefore = harness.sent.length

    const resent = await harness.verification.resend(first.verificationToken)

    expect(resent).toEqual({ ok: false, code: "unauthenticated" })
    if (second === undefined || !second.ok) throw new Error("unexpected")
    expect(harness.sent).toHaveLength(sentBefore + 1)
    const secondCode = codeFrom(harness.sentTo(credentials.email).at(-1))
    const oldToken = await harness.sessionService.verify({ verificationToken: first.verificationToken, code: secondCode })
    const newToken = await harness.sessionService.verify({ verificationToken: second.verificationToken, code: secondCode })
    expect(oldToken).toEqual({ ok: false, code: "unauthenticated" })
    expect(newToken.ok).toBe(true)
  })
})

describe("VerificationService.verify against a resend", () => {
  test("answers unauthenticated and verifies nobody when a resend replaced the code between the compare and the consume", async () => {
    const harness = setup()
    const signedUp = await harness.userService.signUp({ ...credentials, source })
    if (!signedUp.ok) throw new Error("unexpected")
    const oldCode = codeFrom(harness.sentTo(credentials.email).at(-1))
    const consume = harness.emailVerificationRepository.consumeAndVerify
    Object.assign(harness.emailVerificationRepository, {
      consumeAndVerify: async (input: Parameters<typeof consume>[0]) => {
        Object.assign(harness.emailVerificationRepository, { consumeAndVerify: consume })
        await harness.verification.resend(signedUp.verificationToken)
        return consume(input)
      },
    })

    const result = await harness.verification.verify({ verificationToken: signedUp.verificationToken, code: oldCode })

    expect(result).toEqual({ ok: false, code: "unauthenticated" })
    expect((await harness.userRepository.findByEmail(credentials.email))?.verified).toBe(false)
    const newCode = codeFrom(harness.sentTo(credentials.email).at(-1))
    expect(await harness.verification.verify({ verificationToken: signedUp.verificationToken, code: newCode })).toMatchObject({ ok: true })
  })
})

describe("codeMatches", () => {
  test("accepts the code of the stored hash and rejects another code", () => {
    expect(codeMatches("123456", sha256("123456"))).toBe(true)
    expect(codeMatches("123457", sha256("123456"))).toBe(false)
  })

  test("compares equal-length digests: a stored hash of another length answers false instead of throwing", () => {
    expect(codeMatches("123456", "abcd")).toBe(false)
    expect(codeMatches("123456", "")).toBe(false)
  })
})

describe("VerificationService.verify under concurrency", () => {
  test("answers incorrect_code to exactly 5 of 10 parallel wrong codes and code_expired to the rest", async () => {
    const harness = setup()
    const created = await newUser(harness)
    const token = await harness.verification.issue({ ...created, passwordHash: "hash" })

    const results = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        harness.verification.verify({ verificationToken: token, code: `00000${index}` }),
      ),
    )

    const codes = results.map((result) => (result.ok ? "ok" : result.code))
    expect(codes.filter((code) => code === "incorrect_code")).toHaveLength(5)
    expect(codes.filter((code) => code === "code_expired")).toHaveLength(5)
    expect((await harness.emailVerificationRepository.findByTokenHash(sha256(token)))?.attempts).toBe(5)
  })

  test("lets exactly one of 2 parallel right codes succeed and answers the other unauthenticated", async () => {
    const harness = setup()
    const created = await newUser(harness)
    const token = await harness.verification.issue({ ...created, passwordHash: "hash" })
    const code = codeFrom(harness.sentTo(user.email).at(-1))

    const results = await Promise.all([
      harness.verification.verify({ verificationToken: token, code }),
      harness.verification.verify({ verificationToken: token, code }),
    ])

    expect(results.filter((result) => result.ok)).toHaveLength(1)
    expect(results.filter((result) => !result.ok)).toEqual([{ ok: false, code: "unauthenticated" }])
    expect(await harness.emailVerificationRepository.findByTokenHash(sha256(token))).toBeUndefined()
  })

  test("opens exactly one session for 2 parallel right codes", async () => {
    const harness = setup()
    const signedUp = await harness.userService.signUp({ email: user.email, password: "correct horse", source: "203.0.113.7" })
    if (!signedUp.ok) throw new Error("unexpected")
    const code = codeFrom(harness.sentTo(user.email).at(-1))

    const results = await Promise.all([
      harness.sessionService.verify({ verificationToken: signedUp.verificationToken, code }),
      harness.sessionService.verify({ verificationToken: signedUp.verificationToken, code }),
    ])

    expect(results.filter((result) => result.ok)).toHaveLength(1)
  })
})
