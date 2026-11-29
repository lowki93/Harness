import { afterAll, describe, test } from "bun:test"

import { createKyselyUserRepository } from "../../../src/identity/repositories/kysely-user-repository"
import { createDatabase, createPool } from "../../../src/shared/database"
import { createInMemoryRepositories } from "../fakes/in-memory-repositories"
import { describeUserRepositoryContract } from "./user-repository-contract"

describeUserRepositoryContract("in-memory", () => createInMemoryRepositories().userRepository)

// The Kysely suite runs against a migrated Postgres only; `bun run test` skips it without DATABASE_URL.
const databaseUrl = process.env["DATABASE_URL"]

if (databaseUrl === undefined) {
  describe.skip("Kysely UserRepository", () => {
    test("needs DATABASE_URL", () => {})
  })
} else {
  const database = createDatabase(createPool(databaseUrl))
  afterAll(async () => {
    await database.destroy()
  })
  describeUserRepositoryContract("Kysely", () => createKyselyUserRepository(database))
}
