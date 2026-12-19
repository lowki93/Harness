import { randomUUID } from "node:crypto"

import { describe, expect, test } from "bun:test"

import type { PasskeyRegistrationRepository } from "../../../src/identity/repositories/passkey-registration-repository"
import type { UserRepository } from "../../../src/identity/repositories/user-repository"

export interface PasskeyRegistrationHarness {
  readonly users: UserRepository
  readonly registrations: PasskeyRegistrationRepository
}

const expiresAt = new Date("2026-01-01T00:05:00Z")
const beforeExpiry = new Date("2026-01-01T00:04:00Z")

const newUser = async ({ users }: PasskeyRegistrationHarness) => {
  const created = await users.create({ email: `${randomUUID()}@example.com`, passwordHash: "hash", now: new Date() })
  if (created === "email_taken") throw new Error("unique email collided")
  return created.id
}

export const describePasskeyRegistrationRepositoryContract = (
  name: string,
  createHarness: () => PasskeyRegistrationHarness,
) => {
  describe(`${name} PasskeyRegistrationRepository`, () => {
    test("consume answers the saved challenge once", async () => {
      const harness = createHarness()
      const userId = await newUser(harness)
      await harness.registrations.save({ userId, challenge: "challenge-1", expiresAt })

      expect(await harness.registrations.consume(userId, beforeExpiry)).toBe("challenge-1")
      expect(await harness.registrations.consume(userId, beforeExpiry)).toBeUndefined()
    })

    test("consume answers undefined for a User with no challenge", async () => {
      const harness = createHarness()

      expect(await harness.registrations.consume(await newUser(harness), beforeExpiry)).toBeUndefined()
    })

    test("save replaces the earlier challenge of the same User", async () => {
      const harness = createHarness()
      const userId = await newUser(harness)
      await harness.registrations.save({ userId, challenge: "first", expiresAt })
      await harness.registrations.save({ userId, challenge: "second", expiresAt })

      expect(await harness.registrations.consume(userId, beforeExpiry)).toBe("second")
    })

    test("an expired challenge is not answered, and is gone", async () => {
      const harness = createHarness()
      const userId = await newUser(harness)
      await harness.registrations.save({ userId, challenge: "late", expiresAt })

      expect(await harness.registrations.consume(userId, expiresAt)).toBeUndefined()
      expect(await harness.registrations.consume(userId, beforeExpiry)).toBeUndefined()
    })

    test("deleting the User deletes the challenge", async () => {
      const harness = createHarness()
      const userId = await newUser(harness)
      await harness.registrations.save({ userId, challenge: "gone", expiresAt })

      await harness.users.deleteById(userId)

      expect(await harness.registrations.consume(userId, beforeExpiry)).toBeUndefined()
    })
  })
}
