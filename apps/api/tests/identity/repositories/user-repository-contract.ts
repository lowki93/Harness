import { randomUUID } from "node:crypto"

import { describe, expect, test } from "bun:test"

import type { EmailChangeRepository } from "../../../src/identity/repositories/email-change-repository"
import type { PasswordResetRepository } from "../../../src/identity/repositories/password-reset-repository"
import type { SessionRepository } from "../../../src/identity/repositories/session-repository"
import type { EmailVerificationRepository } from "../../../src/identity/repositories/email-verification-repository"
import type { UserRepository } from "../../../src/identity/repositories/user-repository"

export interface UserHarness {
  readonly users: UserRepository
  // A user becomes verified through the code flow only.
  readonly verifications: EmailVerificationRepository
  readonly sessions: SessionRepository
  readonly emailChanges: EmailChangeRepository
  readonly passwordResets: PasswordResetRepository
}

// Every test builds its own unique email, so a shared database needs no cleanup.
const uniqueEmail = () => `${randomUUID()}@example.com`

export const describeUserRepositoryContract = (name: string, createHarness: () => UserHarness) => {
  const createRepository = () => createHarness().users
  describe(`${name} UserRepository`, () => {
    describe("create", () => {
      test("returns the new user with the email as given", async () => {
        const repository = createRepository()
        const email = uniqueEmail()

        const result = await repository.create({ email, passwordHash: "hash", now: new Date() })

        expect(result).not.toBe("email_taken")
        expect(result).toMatchObject({ email })
      })

      test("returns email_taken for an email already registered", async () => {
        const repository = createRepository()
        const email = uniqueEmail()
        await repository.create({ email, passwordHash: "hash", now: new Date() })

        const result = await repository.create({ email, passwordHash: "other", now: new Date() })

        expect(result).toBe("email_taken")
      })
    })

    describe("findByEmail", () => {
      test("returns the user with its password hash", async () => {
        const repository = createRepository()
        const email = uniqueEmail()
        const created = await repository.create({ email, passwordHash: "secret-hash", now: new Date() })

        const found = await repository.findByEmail(email)

        expect(found).toEqual({
          id: created === "email_taken" ? "" : created.id,
          email,
          passwordHash: "secret-hash",
          verified: false,
        })
      })

      test("returns undefined for an unknown email", async () => {
        const repository = createRepository()

        expect(await repository.findByEmail(uniqueEmail())).toBeUndefined()
      })
    })

    describe("findById", () => {
      test("returns the user with its password hash and unverified state", async () => {
        const repository = createRepository()
        const email = uniqueEmail()
        const created = await repository.create({ email, passwordHash: "secret-hash", now: new Date() })
        const id = created === "email_taken" ? "" : created.id

        expect(await repository.findById(id)).toEqual({ id, email, passwordHash: "secret-hash", verified: false })
      })

      test("returns undefined for an unknown id", async () => {
        expect(await createRepository().findById(randomUUID())).toBeUndefined()
      })
    })

    describe("replaceUnverifiedPassword", () => {
      test("replaces the password of an unverified user and keeps its id", async () => {
        const repository = createRepository()
        const email = uniqueEmail()
        const created = await repository.create({ email, passwordHash: "old-hash", now: new Date() })
        const id = created === "email_taken" ? "" : created.id

        const updated = await repository.replaceUnverifiedPassword({ id, passwordHash: "new-hash" })

        expect(updated).toBe(true)
        expect(await repository.findByEmail(email)).toEqual({ id, email, passwordHash: "new-hash", verified: false })
      })
    })

    describe("updatePassword", () => {
      test("writes the new hash only where the stored hash is the current one", async () => {
        const repository = createRepository()
        const email = uniqueEmail()
        const created = await repository.create({ email, passwordHash: "old-hash", now: new Date() })
        const id = created === "email_taken" ? "" : created.id

        const updated = await repository.updatePassword({ id, currentHash: "old-hash", newHash: "new-hash" })

        expect(updated).toBe(true)
        expect((await repository.findById(id))?.passwordHash).toBe("new-hash")
      })

      test("returns false and writes nothing when the stored hash changed", async () => {
        const repository = createRepository()
        const email = uniqueEmail()
        const created = await repository.create({ email, passwordHash: "other-hash", now: new Date() })
        const id = created === "email_taken" ? "" : created.id

        const updated = await repository.updatePassword({ id, currentHash: "old-hash", newHash: "new-hash" })

        expect(updated).toBe(false)
        expect((await repository.findById(id))?.passwordHash).toBe("other-hash")
      })
    })
    describe("updateEmail", () => {
      test("changes the email of the user and returns the user", async () => {
        const repository = createRepository()
        const email = uniqueEmail()
        const next = uniqueEmail()
        const created = await repository.create({ email, passwordHash: "hash", now: new Date() })
        const id = created === "email_taken" ? "" : created.id

        const result = await repository.updateEmail({ id, email: next })

        expect(result).toEqual({ id, email: next })
        expect(await repository.findByEmail(email)).toBeUndefined()
        expect((await repository.findById(id))?.email).toBe(next)
      })

      test("returns email_taken and changes nothing when another user holds the email", async () => {
        const repository = createRepository()
        const email = uniqueEmail()
        const taken = uniqueEmail()
        const created = await repository.create({ email, passwordHash: "hash", now: new Date() })
        await repository.create({ email: taken, passwordHash: "other", now: new Date() })
        const id = created === "email_taken" ? "" : created.id

        const result = await repository.updateEmail({ id, email: taken })

        expect(result).toBe("email_taken")
        expect((await repository.findById(id))?.email).toBe(email)
      })
    })

    describe("profile", () => {
      const createUser = async (repository: UserRepository) => {
        const email = uniqueEmail()
        const created = await repository.create({ email, passwordHash: "hash", now: new Date() })
        if (created === "email_taken") throw new Error("unexpected")
        return { id: created.id, email }
      }
      const uniqueUsername = () => `u${randomUUID().replaceAll("-", "").slice(0, 15)}`

      test("findProfile returns null username, full name and avatar key for a new user", async () => {
        const repository = createRepository()
        const { id, email } = await createUser(repository)

        expect(await repository.findProfile(id)).toEqual({ id, email, username: null, fullName: null, avatarKey: null })
      })

      test("findProfile returns undefined for an unknown id", async () => {
        expect(await createRepository().findProfile(randomUUID())).toBeUndefined()
      })

      test("updateProfile saves both fields and returns the profile", async () => {
        const repository = createRepository()
        const { id, email } = await createUser(repository)
        const username = uniqueUsername()

        const result = await repository.updateProfile({ id, username, fullName: "Ada Lovelace" })

        expect(result).toEqual({ id, email, username, fullName: "Ada Lovelace", avatarKey: null })
        expect(await repository.findProfile(id)).toEqual({ id, email, username, fullName: "Ada Lovelace", avatarKey: null })
      })

      test("updateProfile clears both fields with null", async () => {
        const repository = createRepository()
        const { id } = await createUser(repository)
        await repository.updateProfile({ id, username: uniqueUsername(), fullName: "Ada" })

        await repository.updateProfile({ id, username: null, fullName: null })

        expect(await repository.findProfile(id)).toMatchObject({ username: null, fullName: null })
      })

      test("updateProfile returns username_taken and writes nothing when another user holds the username", async () => {
        const repository = createRepository()
        const first = await createUser(repository)
        const second = await createUser(repository)
        const username = uniqueUsername()
        await repository.updateProfile({ id: first.id, username, fullName: null })

        const result = await repository.updateProfile({ id: second.id, username, fullName: "Second" })

        expect(result).toBe("username_taken")
        expect(await repository.findProfile(second.id)).toMatchObject({ username: null, fullName: null })
      })

      test("updateProfile lets a user save its own username again and frees the old one when it changes", async () => {
        const repository = createRepository()
        const first = await createUser(repository)
        const second = await createUser(repository)
        const username = uniqueUsername()
        await repository.updateProfile({ id: first.id, username, fullName: null })

        expect(await repository.updateProfile({ id: first.id, username, fullName: "Again" })).toMatchObject({ username })
        await repository.updateProfile({ id: first.id, username: uniqueUsername(), fullName: null })
        expect(await repository.updateProfile({ id: second.id, username, fullName: null })).toMatchObject({ username })
      })

      test("updateProfile returns undefined for an unknown id", async () => {
        const result = await createRepository().updateProfile({ id: randomUUID(), username: null, fullName: null })

        expect(result).toBeUndefined()
      })

      test("setAvatarKey stores and clears the key", async () => {
        const repository = createRepository()
        const { id } = await createUser(repository)

        expect(await repository.setAvatarKey({ id, avatarKey: `avatars/${id}/a.jpg` })).toBe(true)
        expect((await repository.findProfile(id))?.avatarKey).toBe(`avatars/${id}/a.jpg`)
        expect(await repository.setAvatarKey({ id, avatarKey: null })).toBe(true)
        expect((await repository.findProfile(id))?.avatarKey).toBeNull()
      })

      test("setAvatarKey returns false for an unknown id", async () => {
        expect(await createRepository().setAvatarKey({ id: randomUUID(), avatarKey: "avatars/x/a.jpg" })).toBe(false)
      })
    })

    describe("deleteUnverifiedByEmail", () => {
      test("removes the unverified holder of the email", async () => {
        const repository = createRepository()
        const email = uniqueEmail()
        await repository.create({ email, passwordHash: "hash", now: new Date() })

        await repository.deleteUnverifiedByEmail(email)

        expect(await repository.findByEmail(email)).toBeUndefined()
      })

      test("never removes a verified holder", async () => {
        const { users: repository, verifications } = createHarness()
        const email = uniqueEmail()
        const created = await repository.create({ email, passwordHash: "hash", now: new Date() })
        const id = created === "email_taken" ? "" : created.id
        const tokenHash = randomUUID()
        const expiresAt = new Date("2026-01-01T00:15:00Z")
        await verifications.save({ userId: id, tokenHash, codeHash: "code", passwordHash: "hash", expiresAt })
        await verifications.consumeAndVerify({ tokenHash, codeHash: "code", now: new Date("2026-01-01T00:05:00Z") })

        await repository.deleteUnverifiedByEmail(email)

        expect(await repository.findByEmail(email)).toMatchObject({ id, verified: true })
      })
    })

    describe("deleteById", () => {
      test("removes the user and every attached row and returns true", async () => {
        const { users: repository, verifications, sessions, emailChanges, passwordResets } = createHarness()
        const email = uniqueEmail()
        const created = await repository.create({ email, passwordHash: "hash", now: new Date() })
        const id = created === "email_taken" ? "" : created.id
        const expiresAt = new Date("2026-01-01T00:15:00Z")
        const verificationToken = randomUUID()
        await verifications.save({
          userId: id,
          tokenHash: verificationToken,
          codeHash: "code",
          passwordHash: "hash",
          expiresAt,
        })
        const sessionToken = randomUUID()
        await sessions.create({ userId: id, tokenHash: sessionToken, now: new Date(), expectedPasswordHash: "hash", deviceLabel: null })
        await emailChanges.save({ userId: id, newEmail: uniqueEmail(), codeHash: "code", expiresAt })
        const resetToken = randomUUID()
        await passwordResets.save({ userId: id, tokenHash: resetToken, codeHash: "code", expiresAt })
        // The rows exist before the deletion, so the assertions below prove the cascade.
        expect(await sessions.findByTokenHash(sessionToken)).toBeDefined()
        expect(await emailChanges.find(id)).toBeDefined()
        expect((await passwordResets.consumeAttempt(resetToken, new Date("2026-01-01T00:05:00Z"))).status).toBe(
          "reserved",
        )

        const removed = await repository.deleteById(id)

        expect(removed).toBe(true)
        expect(await repository.findById(id)).toBeUndefined()
        expect(await repository.findByEmail(email)).toBeUndefined()
        expect(await verifications.findByTokenHash(verificationToken)).toBeUndefined()
        expect(await sessions.findByTokenHash(sessionToken)).toBeUndefined()
        expect(await emailChanges.find(id)).toBeUndefined()
        expect((await passwordResets.consumeAttempt(resetToken, new Date("2026-01-01T00:05:00Z"))).status).toBe(
          "unknown",
        )
      })

      test("returns false for an unknown id", async () => {
        const repository = createRepository()

        expect(await repository.deleteById(randomUUID())).toBe(false)
      })

      test("returns false the second time", async () => {
        const repository = createRepository()
        const created = await repository.create({ email: uniqueEmail(), passwordHash: "hash", now: new Date() })
        const id = created === "email_taken" ? "" : created.id

        await repository.deleteById(id)

        expect(await repository.deleteById(id)).toBe(false)
      })
    })
  })
}
