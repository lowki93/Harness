import { randomUUID } from "node:crypto"

import { describe, expect, test } from "bun:test"

import type { EmailVerificationRepository } from "../../../src/identity/repositories/email-verification-repository"
import type { UserRepository } from "../../../src/identity/repositories/user-repository"

export interface VerificationHarness {
  readonly users: UserRepository
  readonly verifications: EmailVerificationRepository
}

const expiresAt = new Date("2026-01-01T00:15:00Z")
const beforeExpiry = new Date("2026-01-01T00:05:00Z")

// Every test builds its own user and token hashes, so a shared database needs no cleanup.
const newUser = async ({ users }: VerificationHarness) => {
  const created = await users.create({ email: `${randomUUID()}@example.com`, passwordHash: "hash", now: new Date() })
  if (created === "email_taken") throw new Error("unique email collided")
  return created.id
}

export const describeEmailVerificationRepositoryContract = (name: string, createHarness: () => VerificationHarness) => {
  describe(`${name} EmailVerificationRepository`, () => {
    test("findByTokenHash returns the saved row with no failed attempt", async () => {
      const harness = createHarness()
      const userId = await newUser(harness)
      const tokenHash = randomUUID()

      await harness.verifications.save({ userId, tokenHash, codeHash: "code-hash", passwordHash: "hash", expiresAt })

      expect(await harness.verifications.findByTokenHash(tokenHash)).toEqual({
        userId,
        tokenHash,
        codeHash: "code-hash",
        passwordHash: "hash",
        expiresAt,
        attempts: 0,
      })
    })

    test("findByTokenHash returns undefined for an unknown token hash", async () => {
      expect(await createHarness().verifications.findByTokenHash(randomUUID())).toBeUndefined()
    })

    test("save replaces the row of the same user and resets the attempts", async () => {
      const harness = createHarness()
      const userId = await newUser(harness)
      const firstHash = randomUUID()
      const secondHash = randomUUID()
      await harness.verifications.save({ userId, tokenHash: firstHash, codeHash: "first", passwordHash: "hash", expiresAt })
      await harness.verifications.consumeAttempt(firstHash, beforeExpiry)

      await harness.verifications.save({ userId, tokenHash: secondHash, codeHash: "second", passwordHash: "hash", expiresAt })

      expect(await harness.verifications.findByTokenHash(firstHash)).toBeUndefined()
      expect(await harness.verifications.findByTokenHash(secondHash)).toMatchObject({ codeHash: "second", attempts: 0 })
    })

    describe("replaceCode", () => {
      test("replaces the code and expiry of the row in place, keeps the token and resets the attempts", async () => {
        const harness = createHarness()
        const userId = await newUser(harness)
        const tokenHash = randomUUID()
        await harness.verifications.save({ userId, tokenHash, codeHash: "first", passwordHash: "hash", expiresAt })
        await harness.verifications.consumeAttempt(tokenHash, beforeExpiry)
        const laterExpiry = new Date("2026-01-01T00:30:00Z")

        const replaced = await harness.verifications.replaceCode({ tokenHash, codeHash: "second", expiresAt: laterExpiry })

        expect(replaced).toEqual({ userId, tokenHash, codeHash: "second", passwordHash: "hash", expiresAt: laterExpiry, attempts: 0 })
        expect(await harness.verifications.findByTokenHash(tokenHash)).toEqual(replaced)
      })

      test("answers undefined and creates no row for an unknown token hash", async () => {
        const harness = createHarness()
        const tokenHash = randomUUID()

        const replaced = await harness.verifications.replaceCode({ tokenHash, codeHash: "code", expiresAt })

        expect(replaced).toBeUndefined()
        expect(await harness.verifications.findByTokenHash(tokenHash)).toBeUndefined()
      })

      test("does not bring back a token that a re-sign-up superseded", async () => {
        const harness = createHarness()
        const userId = await newUser(harness)
        const oldHash = randomUUID()
        const newHash = randomUUID()
        await harness.verifications.save({ userId, tokenHash: oldHash, codeHash: "old", passwordHash: "hash", expiresAt })
        await harness.verifications.delete(userId)
        await harness.verifications.save({ userId, tokenHash: newHash, codeHash: "new", passwordHash: "hash", expiresAt })

        const replaced = await harness.verifications.replaceCode({ tokenHash: oldHash, codeHash: "resent", expiresAt })

        expect(replaced).toBeUndefined()
        expect(await harness.verifications.findByTokenHash(oldHash)).toBeUndefined()
        expect(await harness.verifications.findByTokenHash(newHash)).toMatchObject({ codeHash: "new" })
      })

      test("answers undefined when the password changed since the row was issued", async () => {
        const harness = createHarness()
        const userId = await newUser(harness)
        const tokenHash = randomUUID()
        await harness.verifications.save({ userId, tokenHash, codeHash: "code-hash", passwordHash: "hash", expiresAt })
        await harness.users.replaceUnverifiedPassword({ id: userId, passwordHash: "new-hash" })

        expect(await harness.verifications.replaceCode({ tokenHash, codeHash: "resent", expiresAt })).toBeUndefined()
        expect(await harness.verifications.findByTokenHash(tokenHash)).toMatchObject({ codeHash: "code-hash" })
      })
    })

    describe("consumeAttempt", () => {
      const saved = async () => {
        const harness = createHarness()
        const userId = await newUser(harness)
        const tokenHash = randomUUID()
        await harness.verifications.save({ userId, tokenHash, codeHash: "code-hash", passwordHash: "hash", expiresAt })
        return { harness, userId, tokenHash }
      }

      test("reserves an attempt and returns the row counting it", async () => {
        const { harness, userId, tokenHash } = await saved()

        const first = await harness.verifications.consumeAttempt(tokenHash, beforeExpiry)
        const second = await harness.verifications.consumeAttempt(tokenHash, beforeExpiry)

        expect(first).toEqual({
          status: "reserved",
          verification: { userId, tokenHash, codeHash: "code-hash", passwordHash: "hash", expiresAt, attempts: 1 },
        })
        expect(second).toMatchObject({ status: "reserved", verification: { attempts: 2 } })
        expect((await harness.verifications.findByTokenHash(tokenHash))?.attempts).toBe(2)
      })

      test("answers unknown for an unknown token hash", async () => {
        const result = await createHarness().verifications.consumeAttempt(randomUUID(), beforeExpiry)

        expect(result).toEqual({ status: "unknown" })
      })

      test("answers unusable once the row is expired, without counting an attempt", async () => {
        const { harness, userId, tokenHash } = await saved()

        const result = await harness.verifications.consumeAttempt(tokenHash, expiresAt)

        expect(result).toEqual({ status: "unusable", userId })
        expect((await harness.verifications.findByTokenHash(tokenHash))?.attempts).toBe(0)
      })

      test("reserves exactly 5 of 10 concurrent attempts", async () => {
        const { harness, tokenHash } = await saved()

        const results = await Promise.all(
          Array.from({ length: 10 }, () => harness.verifications.consumeAttempt(tokenHash, beforeExpiry)),
        )

        expect(results.filter((result) => result.status === "reserved")).toHaveLength(5)
        expect(results.filter((result) => result.status === "unusable")).toHaveLength(5)
        expect((await harness.verifications.findByTokenHash(tokenHash))?.attempts).toBe(5)
      })
    })

    describe("consumeAndVerify", () => {
      test("deletes the row, marks the user verified and returns the user with the hash the row was bound to", async () => {
        const harness = createHarness()
        const email = `${randomUUID()}@example.com`
        const created = await harness.users.create({ email, passwordHash: "hash", now: new Date() })
        const userId = created === "email_taken" ? "" : created.id
        const tokenHash = randomUUID()
        await harness.verifications.save({ userId, tokenHash, codeHash: "code-hash", passwordHash: "hash", expiresAt })

        const result = await harness.verifications.consumeAndVerify({ tokenHash, codeHash: "code-hash", now: beforeExpiry })

        expect(result).toEqual({ userId, email, passwordHash: "hash" })
        expect(await harness.verifications.findByTokenHash(tokenHash)).toBeUndefined()
        expect((await harness.users.findById(userId))?.verified).toBe(true)
      })

      test("answers undefined for an unknown or expired token hash and leaves the user unverified", async () => {
        const harness = createHarness()
        const userId = await newUser(harness)
        const tokenHash = randomUUID()
        await harness.verifications.save({ userId, tokenHash, codeHash: "code-hash", passwordHash: "hash", expiresAt })

        expect(await harness.verifications.consumeAndVerify({ tokenHash: randomUUID(), codeHash: "code-hash", now: beforeExpiry })).toBeUndefined()
        expect(await harness.verifications.consumeAndVerify({ tokenHash, codeHash: "code-hash", now: expiresAt })).toBeUndefined()
        expect((await harness.users.findById(userId))?.verified).toBe(false)
      })

      test("answers undefined and keeps the row when the code hash is not the one compared (resend between compare and consume)", async () => {
        const harness = createHarness()
        const userId = await newUser(harness)
        const tokenHash = randomUUID()
        await harness.verifications.save({ userId, tokenHash, codeHash: "old-code", passwordHash: "hash", expiresAt })
        await harness.verifications.replaceCode({ tokenHash, codeHash: "new-code", expiresAt })

        const result = await harness.verifications.consumeAndVerify({ tokenHash, codeHash: "old-code", now: beforeExpiry })

        expect(result).toBeUndefined()
        expect(await harness.verifications.findByTokenHash(tokenHash)).toMatchObject({ codeHash: "new-code" })
        expect((await harness.users.findById(userId))?.verified).toBe(false)
      })

      test("answers undefined and verifies nobody when the password was replaced after the row was issued", async () => {
        const harness = createHarness()
        const userId = await newUser(harness)
        const tokenHash = randomUUID()
        await harness.verifications.save({ userId, tokenHash, codeHash: "code-hash", passwordHash: "hash", expiresAt })
        await harness.users.replaceUnverifiedPassword({ id: userId, passwordHash: "new-hash" })

        const result = await harness.verifications.consumeAndVerify({ tokenHash, codeHash: "code-hash", now: beforeExpiry })

        expect(result).toBeUndefined()
        expect((await harness.users.findById(userId))?.verified).toBe(false)
      })

      test("makes a verified user unreplaceable: replaceUnverifiedPassword then answers false", async () => {
        const harness = createHarness()
        const userId = await newUser(harness)
        const tokenHash = randomUUID()
        await harness.verifications.save({ userId, tokenHash, codeHash: "code-hash", passwordHash: "hash", expiresAt })
        await harness.verifications.consumeAndVerify({ tokenHash, codeHash: "code-hash", now: beforeExpiry })

        const replaced = await harness.users.replaceUnverifiedPassword({ id: userId, passwordHash: "new-hash" })

        expect(replaced).toBe(false)
        expect((await harness.users.findById(userId))?.passwordHash).toBe("hash")
      })

      test("lets exactly one of 2 concurrent consumers win", async () => {
        const harness = createHarness()
        const userId = await newUser(harness)
        const tokenHash = randomUUID()
        await harness.verifications.save({ userId, tokenHash, codeHash: "code-hash", passwordHash: "hash", expiresAt })

        const results = await Promise.all([
          harness.verifications.consumeAndVerify({ tokenHash, codeHash: "code-hash", now: beforeExpiry }),
          harness.verifications.consumeAndVerify({ tokenHash, codeHash: "code-hash", now: beforeExpiry }),
        ])

        expect(results.filter((result) => result !== undefined)).toHaveLength(1)
      })
    })

    test("delete removes the row of the user", async () => {
      const harness = createHarness()
      const userId = await newUser(harness)
      const tokenHash = randomUUID()
      await harness.verifications.save({ userId, tokenHash, codeHash: "code-hash", passwordHash: "hash", expiresAt })

      await harness.verifications.delete(userId)

      expect(await harness.verifications.findByTokenHash(tokenHash)).toBeUndefined()
    })

    test("token_hash is unique across users", async () => {
      const harness = createHarness()
      const tokenHash = randomUUID()
      await harness.verifications.save({ userId: await newUser(harness), tokenHash, codeHash: "a", passwordHash: "hash", expiresAt })

      const duplicate = harness.verifications.save({ userId: await newUser(harness), tokenHash, codeHash: "b", passwordHash: "hash", expiresAt })

      await expect(duplicate).rejects.toThrow()
    })
  })
}
