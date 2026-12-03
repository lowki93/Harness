import { randomUUID } from "node:crypto"

import { describe, expect, test } from "bun:test"

import type { UserRepository } from "../../../src/identity/repositories/user-repository"

// Every test builds its own unique email, so a shared database needs no cleanup.
const uniqueEmail = () => `${randomUUID()}@example.com`

export const describeUserRepositoryContract = (name: string, createRepository: () => UserRepository) => {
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

    describe("markVerified", () => {
      test("makes findByEmail and findById report the user as verified", async () => {
        const repository = createRepository()
        const email = uniqueEmail()
        const created = await repository.create({ email, passwordHash: "hash", now: new Date() })
        const id = created === "email_taken" ? "" : created.id

        await repository.markVerified({ id, now: new Date() })

        expect((await repository.findByEmail(email))?.verified).toBe(true)
        expect((await repository.findById(id))?.verified).toBe(true)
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

      test("answers false and does nothing for a verified user", async () => {
        const repository = createRepository()
        const email = uniqueEmail()
        const created = await repository.create({ email, passwordHash: "old-hash", now: new Date() })
        const id = created === "email_taken" ? "" : created.id
        await repository.markVerified({ id, now: new Date() })

        const updated = await repository.replaceUnverifiedPassword({ id, passwordHash: "new-hash" })

        expect(updated).toBe(false)
        expect((await repository.findByEmail(email))?.passwordHash).toBe("old-hash")
      })
    })
  })
}
