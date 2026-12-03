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

      await harness.verifications.save({ userId, tokenHash, codeHash: "code-hash", expiresAt })

      expect(await harness.verifications.findByTokenHash(tokenHash)).toEqual({
        userId,
        tokenHash,
        codeHash: "code-hash",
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
      await harness.verifications.save({ userId, tokenHash: firstHash, codeHash: "first", expiresAt })
      await harness.verifications.consumeAttempt(firstHash, beforeExpiry)

      await harness.verifications.save({ userId, tokenHash: secondHash, codeHash: "second", expiresAt })

      expect(await harness.verifications.findByTokenHash(firstHash)).toBeUndefined()
      expect(await harness.verifications.findByTokenHash(secondHash)).toMatchObject({ codeHash: "second", attempts: 0 })
    })

    describe("consumeAttempt", () => {
      const saved = async () => {
        const harness = createHarness()
        const userId = await newUser(harness)
        const tokenHash = randomUUID()
        await harness.verifications.save({ userId, tokenHash, codeHash: "code-hash", expiresAt })
        return { harness, userId, tokenHash }
      }

      test("reserves an attempt and returns the row counting it", async () => {
        const { harness, userId, tokenHash } = await saved()

        const first = await harness.verifications.consumeAttempt(tokenHash, beforeExpiry)
        const second = await harness.verifications.consumeAttempt(tokenHash, beforeExpiry)

        expect(first).toEqual({
          status: "reserved",
          verification: { userId, tokenHash, codeHash: "code-hash", expiresAt, attempts: 1 },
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
      test("deletes the row, marks the user verified and returns the user", async () => {
        const harness = createHarness()
        const email = `${randomUUID()}@example.com`
        const created = await harness.users.create({ email, passwordHash: "hash", now: new Date() })
        const userId = created === "email_taken" ? "" : created.id
        const tokenHash = randomUUID()
        await harness.verifications.save({ userId, tokenHash, codeHash: "code-hash", expiresAt })

        const result = await harness.verifications.consumeAndVerify({ tokenHash, now: beforeExpiry })

        expect(result).toEqual({ userId, email })
        expect(await harness.verifications.findByTokenHash(tokenHash)).toBeUndefined()
        expect((await harness.users.findById(userId))?.verified).toBe(true)
      })

      test("answers undefined for an unknown or expired token hash and leaves the user unverified", async () => {
        const harness = createHarness()
        const userId = await newUser(harness)
        const tokenHash = randomUUID()
        await harness.verifications.save({ userId, tokenHash, codeHash: "code-hash", expiresAt })

        expect(await harness.verifications.consumeAndVerify({ tokenHash: randomUUID(), now: beforeExpiry })).toBeUndefined()
        expect(await harness.verifications.consumeAndVerify({ tokenHash, now: expiresAt })).toBeUndefined()
        expect((await harness.users.findById(userId))?.verified).toBe(false)
      })

      test("lets exactly one of 2 concurrent consumers win", async () => {
        const harness = createHarness()
        const userId = await newUser(harness)
        const tokenHash = randomUUID()
        await harness.verifications.save({ userId, tokenHash, codeHash: "code-hash", expiresAt })

        const results = await Promise.all([
          harness.verifications.consumeAndVerify({ tokenHash, now: beforeExpiry }),
          harness.verifications.consumeAndVerify({ tokenHash, now: beforeExpiry }),
        ])

        expect(results.filter((result) => result !== undefined)).toHaveLength(1)
      })
    })

    test("delete removes the row of the user", async () => {
      const harness = createHarness()
      const userId = await newUser(harness)
      const tokenHash = randomUUID()
      await harness.verifications.save({ userId, tokenHash, codeHash: "code-hash", expiresAt })

      await harness.verifications.delete(userId)

      expect(await harness.verifications.findByTokenHash(tokenHash)).toBeUndefined()
    })

    test("token_hash is unique across users", async () => {
      const harness = createHarness()
      const tokenHash = randomUUID()
      await harness.verifications.save({ userId: await newUser(harness), tokenHash, codeHash: "a", expiresAt })

      const duplicate = harness.verifications.save({ userId: await newUser(harness), tokenHash, codeHash: "b", expiresAt })

      await expect(duplicate).rejects.toThrow()
    })
  })
}
