import { randomUUID } from "node:crypto"

import { describe, expect, test } from "bun:test"

import type { EmailVerificationRepository } from "../../../src/identity/repositories/email-verification-repository"
import type { UserRepository } from "../../../src/identity/repositories/user-repository"

export interface VerificationHarness {
  readonly users: UserRepository
  readonly verifications: EmailVerificationRepository
}

const expiresAt = new Date("2026-01-01T00:15:00Z")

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
      await harness.verifications.recordFailedAttempt(userId)

      await harness.verifications.save({ userId, tokenHash: secondHash, codeHash: "second", expiresAt })

      expect(await harness.verifications.findByTokenHash(firstHash)).toBeUndefined()
      expect(await harness.verifications.findByTokenHash(secondHash)).toMatchObject({ codeHash: "second", attempts: 0 })
    })

    test("recordFailedAttempt counts each failed attempt in the row", async () => {
      const harness = createHarness()
      const userId = await newUser(harness)
      const tokenHash = randomUUID()
      await harness.verifications.save({ userId, tokenHash, codeHash: "code-hash", expiresAt })

      await harness.verifications.recordFailedAttempt(userId)
      await harness.verifications.recordFailedAttempt(userId)

      expect((await harness.verifications.findByTokenHash(tokenHash))?.attempts).toBe(2)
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
