import { randomUUID } from "node:crypto"

import { describe, expect, test } from "bun:test"

import type { SecondFactorRepository } from "../../../src/identity/repositories/second-factor-repository"
import type { UserRepository } from "../../../src/identity/repositories/user-repository"

export interface SecondFactorHarness {
  readonly users: UserRepository
  readonly steps: SecondFactorRepository
}

const now = new Date("2026-01-01T00:00:00Z")
const expiresAt = new Date("2026-01-01T00:05:00Z")
const beforeExpiry = new Date("2026-01-01T00:04:00Z")

const newUser = async ({ users }: SecondFactorHarness) => {
  const created = await users.create({ email: `${randomUUID()}@example.com`, passwordHash: "hash", now })
  if (created === "email_taken") throw new Error("unique email collided")
  return created.id
}

// A saved step with a unique token hash, so a shared database needs no cleanup.
const issue = async (harness: SecondFactorHarness) => {
  const userId = await newUser(harness)
  const tokenHash = randomUUID()
  expect(await harness.steps.save({ userId, tokenHash, passwordHash: "hash", expiresAt })).toBe(true)
  return { userId, tokenHash }
}

export const describeSecondFactorRepositoryContract = (name: string, createHarness: () => SecondFactorHarness) => {
  describe(`${name} SecondFactorRepository`, () => {
    test("a saved step is live, with no challenge, code or attempt", async () => {
      const harness = createHarness()
      const { userId, tokenHash } = await issue(harness)

      expect(await harness.steps.consumeAttempt(tokenHash, beforeExpiry)).toEqual({
        userId,
        tokenHash,
        passwordHash: "hash",
        challenge: null,
        codeHash: null,
        handoffCodeHash: null,
        expiresAt,
        attempts: 1,
      })
    })

    test("findLive answers a step only while it is live", async () => {
      const harness = createHarness()
      const { userId, tokenHash } = await issue(harness)

      expect(await harness.steps.findLive(tokenHash, beforeExpiry)).toMatchObject({ userId, tokenHash, attempts: 0 })
      expect(await harness.steps.findLive(tokenHash, expiresAt)).toBeUndefined()
      expect(await harness.steps.findLive(randomUUID(), now)).toBeUndefined()
    })

    test("save replaces the step of the same User and clears what it held", async () => {
      const harness = createHarness()
      const { userId, tokenHash: first } = await issue(harness)
      await harness.steps.setChallenge({ tokenHash: first, challenge: "challenge", now })
      await harness.steps.setCode({ tokenHash: first, codeHash: "code", now })
      const second = randomUUID()

      await harness.steps.save({ userId, tokenHash: second, passwordHash: "hash", expiresAt })

      expect(await harness.steps.takeChallenge(first, beforeExpiry)).toBeUndefined()
      expect(await harness.steps.takeChallenge(second, beforeExpiry)).toMatchObject({ challenge: null, codeHash: null, attempts: 0 })
    })

    test("save writes nothing when the password it is bound to is no longer the User's", async () => {
      const harness = createHarness()
      const userId = await newUser(harness)
      const tokenHash = randomUUID()

      expect(await harness.steps.save({ userId, tokenHash, passwordHash: "stale", expiresAt })).toBe(false)
      expect(await harness.steps.takeChallenge(tokenHash, beforeExpiry)).toBeUndefined()
    })

    test("a password change kills the step", async () => {
      const harness = createHarness()
      const { userId, tokenHash } = await issue(harness)
      await harness.users.updatePassword({ id: userId, currentHash: "hash", newHash: "changed" })

      expect(await harness.steps.setChallenge({ tokenHash, challenge: "c", now })).toBeUndefined()
      expect(await harness.steps.consume({ tokenHash, now })).toBeUndefined()
    })

    test("takeChallenge answers the stored challenge once", async () => {
      const harness = createHarness()
      const { tokenHash } = await issue(harness)
      await harness.steps.setChallenge({ tokenHash, challenge: "challenge-1", now })

      expect((await harness.steps.takeChallenge(tokenHash, beforeExpiry))?.challenge).toBe("challenge-1")
      expect((await harness.steps.takeChallenge(tokenHash, beforeExpiry))?.challenge).toBeNull()
    })

    test("setChallenge replaces the earlier challenge", async () => {
      const harness = createHarness()
      const { tokenHash } = await issue(harness)
      await harness.steps.setChallenge({ tokenHash, challenge: "first", now })
      await harness.steps.setChallenge({ tokenHash, challenge: "second", now })

      expect((await harness.steps.takeChallenge(tokenHash, beforeExpiry))?.challenge).toBe("second")
    })

    test("an expired step answers nothing", async () => {
      const harness = createHarness()
      const { tokenHash } = await issue(harness)

      expect(await harness.steps.setChallenge({ tokenHash, challenge: "c", now: expiresAt })).toBeUndefined()
      expect(await harness.steps.takeChallenge(tokenHash, expiresAt)).toBeUndefined()
      expect(await harness.steps.setCode({ tokenHash, codeHash: "c", now: expiresAt })).toBeUndefined()
      expect(await harness.steps.consumeAttempt(tokenHash, expiresAt)).toBeUndefined()
      expect(await harness.steps.setHandoffCode({ tokenHash, handoffCodeHash: "h", now: expiresAt })).toBe(false)
      expect(await harness.steps.consume({ tokenHash, now: expiresAt })).toBeUndefined()
    })

    test("an unknown token answers nothing", async () => {
      const { steps } = createHarness()
      const tokenHash = randomUUID()

      expect(await steps.takeChallenge(tokenHash, now)).toBeUndefined()
      expect(await steps.consumeAttempt(tokenHash, now)).toBeUndefined()
      expect(await steps.consume({ tokenHash, now })).toBeUndefined()
    })

    test("setCode stores the code and resets the attempts", async () => {
      const harness = createHarness()
      const { tokenHash } = await issue(harness)
      await harness.steps.setCode({ tokenHash, codeHash: "first", now })
      await harness.steps.consumeAttempt(tokenHash, beforeExpiry)
      await harness.steps.consumeAttempt(tokenHash, beforeExpiry)

      const replaced = await harness.steps.setCode({ tokenHash, codeHash: "second", now })

      expect(replaced).toMatchObject({ codeHash: "second", attempts: 0 })
    })

    test("consumeAttempt counts each attempt and stops at five", async () => {
      const harness = createHarness()
      const { tokenHash } = await issue(harness)

      const counts: (number | undefined)[] = []
      for (let attempt = 0; attempt < 6; attempt += 1) {
        counts.push((await harness.steps.consumeAttempt(tokenHash, beforeExpiry))?.attempts)
      }

      expect(counts).toEqual([1, 2, 3, 4, 5, undefined])
    })

    test("parallel attempts cannot share a count", async () => {
      const harness = createHarness()
      const { tokenHash } = await issue(harness)

      const results = await Promise.all(Array.from({ length: 8 }, () => harness.steps.consumeAttempt(tokenHash, beforeExpiry)))

      expect(results.filter((result) => result !== undefined)).toHaveLength(5)
    })

    test("consume deletes the step and answers the User once", async () => {
      const harness = createHarness()
      const { userId, tokenHash } = await issue(harness)

      expect(await harness.steps.consume({ tokenHash, now: beforeExpiry })).toEqual({ userId, passwordHash: "hash" })
      expect(await harness.steps.consume({ tokenHash, now: beforeExpiry })).toBeUndefined()
    })

    test("parallel consumes have a single winner", async () => {
      const harness = createHarness()
      const { tokenHash } = await issue(harness)

      const results = await Promise.all(Array.from({ length: 4 }, () => harness.steps.consume({ tokenHash, now: beforeExpiry })))

      expect(results.filter((result) => result !== undefined)).toHaveLength(1)
    })

    test("consume with a code hash needs the stored code", async () => {
      const harness = createHarness()
      const { userId, tokenHash } = await issue(harness)
      await harness.steps.setCode({ tokenHash, codeHash: "code", now })

      expect(await harness.steps.consume({ tokenHash, now: beforeExpiry, codeHash: "other" })).toBeUndefined()
      expect(await harness.steps.consume({ tokenHash, now: beforeExpiry, codeHash: "code" })).toEqual({ userId, passwordHash: "hash" })
    })

    test("consume with a handoff code hash needs the stored handoff code", async () => {
      const harness = createHarness()
      const { userId, tokenHash } = await issue(harness)

      expect(await harness.steps.setHandoffCode({ tokenHash, handoffCodeHash: "handoff", now })).toBe(true)

      expect(await harness.steps.consume({ tokenHash, now: beforeExpiry, handoffCodeHash: "other" })).toBeUndefined()
      expect(await harness.steps.consume({ tokenHash, now: beforeExpiry, handoffCodeHash: "handoff" })).toEqual({
        userId,
        passwordHash: "hash",
      })
    })

    test("a step without a handoff code cannot be consumed with one", async () => {
      const harness = createHarness()
      const { tokenHash } = await issue(harness)

      expect(await harness.steps.consume({ tokenHash, now: beforeExpiry, handoffCodeHash: "anything" })).toBeUndefined()
    })

    test("delete removes the step of the User", async () => {
      const harness = createHarness()
      const { userId, tokenHash } = await issue(harness)

      await harness.steps.delete(userId)

      expect(await harness.steps.consume({ tokenHash, now: beforeExpiry })).toBeUndefined()
    })

    test("deleting the User deletes the step", async () => {
      const harness = createHarness()
      const { userId, tokenHash } = await issue(harness)

      await harness.users.deleteById(userId)

      expect(await harness.steps.consume({ tokenHash, now: beforeExpiry })).toBeUndefined()
    })
  })
}
