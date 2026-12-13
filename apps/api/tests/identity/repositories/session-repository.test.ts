import { randomUUID } from "node:crypto"

import { afterAll, describe, expect, test } from "bun:test"

import { createSessionDatabase } from "../../../src/identity/database/session-database"
import { createUserDatabase } from "../../../src/identity/database/user-database"
import { createDatabase, createPool } from "../../../src/shared/database"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { describeSessionRepositoryContract } from "./session-repository-contract"

describeSessionRepositoryContract("in-memory", createInMemoryRepositories)

// The Kysely suite runs against a migrated Postgres only; `bun run test` skips it without DATABASE_URL.
const databaseUrl = process.env["DATABASE_URL"]

if (databaseUrl === undefined) {
  describe.skip("Kysely SessionRepository", () => {
    test("needs DATABASE_URL", () => {})
  })
} else {
  const database = createDatabase(createPool(databaseUrl))
  afterAll(async () => {
    await database.destroy()
  })
  describeSessionRepositoryContract("Kysely", () => ({
    userRepository: createUserDatabase(database),
    sessionRepository: createSessionDatabase(database),
  }))

  // Needs two connections, so it cannot live in the shared contract: the in-memory double is atomic.
  describe("Kysely SessionRepository against a concurrent password change", () => {
    test("create waits for an uncommitted password change and inserts nothing once it commits", async () => {
      const userRepository = createUserDatabase(database)
      const sessionRepository = createSessionDatabase(database)
      const now = new Date("2026-01-01T10:00:00.000Z")
      const user = await userRepository.create({ email: `${randomUUID()}@example.com`, passwordHash: "hash", now })
      if (user === "email_taken") throw new Error("unexpected email_taken")
      const tokenHash = randomUUID()
      let release = () => {}
      const held = new Promise<void>((resolve) => (release = resolve))
      let changed = () => {}
      const updated = new Promise<void>((resolve) => (changed = resolve))

      const reset = database.transaction().execute(async (transaction) => {
        await transaction.updateTable("users").set({ password_hash: "replaced" }).where("id", "=", user.id).execute()
        changed()
        await held
      })
      await updated
      const creating = sessionRepository.create({ userId: user.id, tokenHash, now, expectedPasswordHash: "hash", deviceLabel: null })
      await new Promise((resolve) => setTimeout(resolve, 200))
      release()
      await reset

      expect(await creating).toBeUndefined()
      expect(await sessionRepository.findByTokenHash(tokenHash)).toBeUndefined()
    })
  })
}
