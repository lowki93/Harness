import { randomUUID } from "node:crypto"

import { describe, expect, test } from "bun:test"

import type { EmailChangeRepository } from "../../../src/identity/repositories/email-change-repository"
import type { UserRepository } from "../../../src/identity/repositories/user-repository"

export interface EmailChangeHarness {
  readonly users: UserRepository
  readonly emailChanges: EmailChangeRepository
}

const expiresAt = new Date("2026-01-01T00:15:00Z")
const beforeExpiry = new Date("2026-01-01T00:05:00Z")

// Every test builds its own user and emails, so a shared database needs no cleanup.
const newUser = async ({ users }: EmailChangeHarness) => {
  const email = `${randomUUID()}@example.com`
  const created = await users.create({ email, passwordHash: "hash", now: new Date() })
  if (created === "email_taken") throw new Error("unique email collided")
  return { id: created.id, email }
}

export const describeEmailChangeRepositoryContract = (name: string, createHarness: () => EmailChangeHarness) => {
  describe(`${name} EmailChangeRepository`, () => {
    test("find returns the saved row with no failed attempt, and undefined for a user with none", async () => {
      const harness = createHarness()
      const { id: userId } = await newUser(harness)
      const newEmail = `${randomUUID()}@example.com`

      await harness.emailChanges.save({ userId, newEmail, codeHash: "code-hash", expiresAt })

      expect(await harness.emailChanges.find(userId)).toEqual({ userId, newEmail, codeHash: "code-hash", expiresAt, attempts: 0 })
      expect(await harness.emailChanges.find(randomUUID())).toBeUndefined()
    })

    test("save replaces the row of the same user and resets the attempts", async () => {
      const harness = createHarness()
      const { id: userId } = await newUser(harness)
      await harness.emailChanges.save({ userId, newEmail: "first@example.com", codeHash: "first", expiresAt })
      await harness.emailChanges.consumeAttempt(userId, beforeExpiry)

      await harness.emailChanges.save({ userId, newEmail: "second@example.com", codeHash: "second", expiresAt })

      expect(await harness.emailChanges.find(userId)).toMatchObject({ newEmail: "second@example.com", codeHash: "second", attempts: 0 })
    })

    describe("replaceCode", () => {
      test("replaces the code and expiry, keeps the address and resets the attempts", async () => {
        const harness = createHarness()
        const { id: userId } = await newUser(harness)
        const later = new Date("2026-01-01T01:00:00Z")
        await harness.emailChanges.save({ userId, newEmail: "next@example.com", codeHash: "old", expiresAt })
        await harness.emailChanges.consumeAttempt(userId, beforeExpiry)

        const replaced = await harness.emailChanges.replaceCode({ userId, codeHash: "new", expiresAt: later })

        expect(replaced).toBe(true)
        expect(await harness.emailChanges.find(userId)).toEqual({
          userId,
          newEmail: "next@example.com",
          codeHash: "new",
          expiresAt: later,
          attempts: 0,
        })
      })

      test("returns false and creates no row when the user has none", async () => {
        const harness = createHarness()
        const { id: userId } = await newUser(harness)

        const replaced = await harness.emailChanges.replaceCode({ userId, codeHash: "new", expiresAt })

        expect(replaced).toBe(false)
        expect(await harness.emailChanges.find(userId)).toBeUndefined()
      })
    })

    describe("consumeAttempt", () => {
      test("counts one attempt and returns the row as it was reserved", async () => {
        const harness = createHarness()
        const { id: userId } = await newUser(harness)
        await harness.emailChanges.save({ userId, newEmail: "next@example.com", codeHash: "code", expiresAt })

        const reserved = await harness.emailChanges.consumeAttempt(userId, beforeExpiry)

        expect(reserved).toMatchObject({ userId, codeHash: "code", attempts: 1 })
        expect((await harness.emailChanges.find(userId))?.attempts).toBe(1)
      })

      test("reserves atomically: parallel callers get at most 5 reservations", async () => {
        const harness = createHarness()
        const { id: userId } = await newUser(harness)
        await harness.emailChanges.save({ userId, newEmail: "next@example.com", codeHash: "code", expiresAt })

        const results = await Promise.all(
          Array.from({ length: 12 }, () => harness.emailChanges.consumeAttempt(userId, beforeExpiry)),
        )

        expect(results.filter((result) => result !== undefined)).toHaveLength(5)
        expect((await harness.emailChanges.find(userId))?.attempts).toBe(5)
      })

      test("returns undefined after 5 attempts, at or past expiry, and with no row", async () => {
        const harness = createHarness()
        const { id: userId } = await newUser(harness)
        await harness.emailChanges.save({ userId, newEmail: "next@example.com", codeHash: "code", expiresAt })

        expect(await harness.emailChanges.consumeAttempt(userId, expiresAt)).toBeUndefined()
        for (let attempt = 0; attempt < 5; attempt++) await harness.emailChanges.consumeAttempt(userId, beforeExpiry)
        expect(await harness.emailChanges.consumeAttempt(userId, beforeExpiry)).toBeUndefined()
        expect(await harness.emailChanges.consumeAttempt(randomUUID(), beforeExpiry)).toBeUndefined()
      })
    })

    test("delete removes the row of the user and leaves the others", async () => {
      const harness = createHarness()
      const first = await newUser(harness)
      const second = await newUser(harness)
      await harness.emailChanges.save({ userId: first.id, newEmail: "a@example.com", codeHash: "a", expiresAt })
      await harness.emailChanges.save({ userId: second.id, newEmail: "b@example.com", codeHash: "b", expiresAt })

      await harness.emailChanges.delete(first.id)

      expect(await harness.emailChanges.find(first.id)).toBeUndefined()
      expect(await harness.emailChanges.find(second.id)).toBeDefined()
    })

    test("deleting the user removes its row", async () => {
      const harness = createHarness()
      const { id: userId, email } = await newUser(harness)
      await harness.emailChanges.save({ userId, newEmail: "next@example.com", codeHash: "code", expiresAt })

      await harness.users.deleteUnverifiedByEmail(email)

      expect(await harness.emailChanges.find(userId)).toBeUndefined()
    })
  })
}
