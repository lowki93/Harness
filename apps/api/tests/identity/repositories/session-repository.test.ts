import { afterAll, describe, test } from "bun:test"

import { createKyselySessionRepository } from "../../../src/identity/repositories/kysely-session-repository"
import { createKyselyUserRepository } from "../../../src/identity/repositories/kysely-user-repository"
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
    userRepository: createKyselyUserRepository(database),
    sessionRepository: createKyselySessionRepository(database),
  }))
}
