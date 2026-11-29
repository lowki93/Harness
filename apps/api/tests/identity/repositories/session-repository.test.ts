import { afterAll, describe, test } from "bun:test"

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
}
