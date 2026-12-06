import { randomUUID } from "node:crypto"

import { describe, expect, test } from "bun:test"

import type { EmailChangeRepository } from "../../../src/identity/repositories/email-change-repository"
import type { EmailVerificationRepository } from "../../../src/identity/repositories/email-verification-repository"
import type { PasswordResetRepository } from "../../../src/identity/repositories/password-reset-repository"
import type { SessionRepository } from "../../../src/identity/repositories/session-repository"
import type { UserRepository } from "../../../src/identity/repositories/user-repository"

export interface PasswordResetHarness {
  readonly users: UserRepository
  readonly sessions: SessionRepository
  readonly verifications: EmailVerificationRepository
  readonly emailChanges: EmailChangeRepository
  readonly resets: PasswordResetRepository
}

const now = new Date("2026-01-01T00:00:00Z")
const expiresAt = new Date("2026-01-01T00:15:00Z")
const beforeExpiry = new Date("2026-01-01T00:05:00Z")

// Every test builds its own user and hashes, so a shared database needs no cleanup.
const newUser = async ({ users }: PasswordResetHarness) => {
  const email = `${randomUUID()}@example.com`
  const created = await users.create({ email, passwordHash: "old-hash", now })
  if (created === "email_taken") throw new Error("unique email collided")
  return { id: created.id, email }
}

export const describePasswordResetRepositoryContract = (name: string, createHarness: () => PasswordResetHarness) => {
  describe(`${name} PasswordResetRepository`, () => {
    describe("consumeAttempt", () => {
      const saved = async () => {
        const harness = createHarness()
        const user = await newUser(harness)
        const tokenHash = randomUUID()
        await harness.resets.save({ userId: user.id, tokenHash, codeHash: "code-hash", expiresAt })
        return { harness, user, tokenHash }
      }

      test("reserves an attempt and returns the row counting it", async () => {
        const { harness, user, tokenHash } = await saved()

        const first = await harness.resets.consumeAttempt(tokenHash, beforeExpiry)
        const second = await harness.resets.consumeAttempt(tokenHash, beforeExpiry)

        expect(first).toEqual({
          status: "reserved",
          reset: { userId: user.id, tokenHash, codeHash: "code-hash", expiresAt, attempts: 1 },
        })
        expect(second).toMatchObject({ status: "reserved", reset: { attempts: 2 } })
      })

      test("answers unknown for an unknown token hash", async () => {
        expect(await createHarness().resets.consumeAttempt(randomUUID(), beforeExpiry)).toEqual({ status: "unknown" })
      })

      test("answers unusable once the cap of 5 attempts is reached", async () => {
        const { harness, user, tokenHash } = await saved()
        for (let attempt = 0; attempt < 5; attempt++) {
          expect(await harness.resets.consumeAttempt(tokenHash, beforeExpiry)).toMatchObject({ status: "reserved" })
        }

        expect(await harness.resets.consumeAttempt(tokenHash, beforeExpiry)).toEqual({ status: "unusable", userId: user.id })
      })

      test("answers unusable at the expiry instant", async () => {
        const { harness, user, tokenHash } = await saved()

        expect(await harness.resets.consumeAttempt(tokenHash, expiresAt)).toEqual({ status: "unusable", userId: user.id })
      })
    })

    test("save replaces the row of the same user: the earlier token is unknown and the attempts restart", async () => {
      const harness = createHarness()
      const user = await newUser(harness)
      const first = randomUUID()
      const second = randomUUID()
      await harness.resets.save({ userId: user.id, tokenHash: first, codeHash: "first", expiresAt })
      await harness.resets.consumeAttempt(first, beforeExpiry)

      await harness.resets.save({ userId: user.id, tokenHash: second, codeHash: "second", expiresAt })

      expect(await harness.resets.consumeAttempt(first, beforeExpiry)).toEqual({ status: "unknown" })
      expect(await harness.resets.consumeAttempt(second, beforeExpiry)).toMatchObject({
        status: "reserved",
        reset: { codeHash: "second", attempts: 1 },
      })
    })

    describe("consume", () => {
      const prepared = async () => {
        const harness = createHarness()
        const user = await newUser(harness)
        const tokenHash = randomUUID()
        const verificationHash = randomUUID()
        const sessionHash = randomUUID()
        await harness.resets.save({ userId: user.id, tokenHash, codeHash: "code-hash", expiresAt })
        await harness.verifications.save({
          userId: user.id,
          tokenHash: verificationHash,
          codeHash: "verification-code",
          passwordHash: "old-hash",
          expiresAt,
        })
        await harness.emailChanges.save({ userId: user.id, newEmail: "next@example.com", codeHash: "change", expiresAt })
        await harness.sessions.create({ userId: user.id, tokenHash: sessionHash, now, expectedPasswordHash: "old-hash", deviceLabel: null })
        const stranger = await newUser(harness)
        const strangerSession = randomUUID()
        await harness.sessions.create({ userId: stranger.id, tokenHash: strangerSession, now, expectedPasswordHash: "old-hash", deviceLabel: null })
        return { harness, user, tokenHash, verificationHash, sessionHash, strangerSession }
      }

      test("sets the password, verifies the user and removes the reset, verification, email change and sessions together", async () => {
        const { harness, user, tokenHash, verificationHash, sessionHash, strangerSession } = await prepared()

        const consumed = await harness.resets.consume({ tokenHash, codeHash: "code-hash", newPasswordHash: "new-hash", now: beforeExpiry })

        expect(consumed).toEqual({ userId: user.id, email: user.email })
        expect(await harness.users.findById(user.id)).toMatchObject({ passwordHash: "new-hash", verified: true })
        expect(await harness.resets.consumeAttempt(tokenHash, beforeExpiry)).toEqual({ status: "unknown" })
        expect(await harness.verifications.findByTokenHash(verificationHash)).toBeUndefined()
        expect(await harness.emailChanges.find(user.id)).toBeUndefined()
        expect(await harness.sessions.findByTokenHash(sessionHash)).toBeUndefined()
        expect(await harness.sessions.findByTokenHash(strangerSession)).toBeDefined()
      })

      test("only one of two parallel calls wins", async () => {
        const { harness, tokenHash } = await prepared()
        const input = { tokenHash, codeHash: "code-hash", newPasswordHash: "new-hash", now: beforeExpiry }

        const results = await Promise.all([harness.resets.consume(input), harness.resets.consume(input)])

        expect(results.filter((result) => result !== undefined)).toHaveLength(1)
      })

      test("changes nothing for a different code hash", async () => {
        const { harness, user, tokenHash, verificationHash, sessionHash } = await prepared()

        const consumed = await harness.resets.consume({ tokenHash, codeHash: "other", newPasswordHash: "new-hash", now: beforeExpiry })

        expect(consumed).toBeUndefined()
        expect(await harness.users.findById(user.id)).toMatchObject({ passwordHash: "old-hash", verified: false })
        expect(await harness.verifications.findByTokenHash(verificationHash)).toBeDefined()
        expect(await harness.emailChanges.find(user.id)).toBeDefined()
        expect(await harness.sessions.findByTokenHash(sessionHash)).toBeDefined()
      })

      test("changes nothing for an expired row or an unknown token", async () => {
        const { harness, user, tokenHash } = await prepared()

        const expired = await harness.resets.consume({ tokenHash, codeHash: "code-hash", newPasswordHash: "new-hash", now: expiresAt })
        const unknown = await harness.resets.consume({ tokenHash: randomUUID(), codeHash: "code-hash", newPasswordHash: "new-hash", now: beforeExpiry })

        expect(expired).toBeUndefined()
        expect(unknown).toBeUndefined()
        expect(await harness.users.findById(user.id)).toMatchObject({ passwordHash: "old-hash" })
      })
    })
  })
}
